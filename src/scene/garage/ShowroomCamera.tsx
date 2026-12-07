import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { createGarageCamera, focusView, orbitEye, orbitUp, setGoal, stepGarageCamera, type FocusFrame, type OrbitView } from '@/game/camera/garageCamera'
import type { Vec3 } from '@/game/core/math'
import type { InteriorSpec } from '@/game/interior'
import { clamp } from '@/game/core/math'
import { bodyBounds, hudHalfAngle, hudLayout, type VehicleSpec, type VehicleSim } from '@/game/vehicle'
import { toWorld } from '@/game/vehicle/attitude'
import { fittedHitches } from '@/state/fitStore'
import { garageView, useGarageStore } from '@/state/garageStore'
import { useHudStore } from '@/state/hudStore'
import { trailers, vehicleSims } from '@/state/trailerStore'
import { showroomPoses } from './showroomPoses'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

/** The showroom's vertical field of view, in degrees; widened (never past `MAX_FOV`) to fit the extended head-up display. */
export const SHOWROOM_FOV = 40
const MAX_FOV = 90
/** Room left either side of the head-up display: its share of the display's half width. */
const HUD_MARGIN = 1.15
/** Easing rate of the field of view, per second. */
const FOV_EASE = 7

/**
 * Field of view framing the garage's head-up display preview across, from the driver's eyes: the main panel alone
 * fits the showroom's own; extended, the view zooms out. The showroom's own for any other focus.
 */
const showroomFov = (aspect: number): number => {
  const { vehicle, tab, focus } = useGarageStore.getState()
  if (!vehicle || tab !== 'vehicle' || focus !== 'hud') return SHOWROOM_FOV
  const spec = vehicleSpecs[vehicle]
  const half = hudHalfAngle(hudLayout(spec.cockpit, spec.hud), useHudStore.getState().previewExtended) * HUD_MARGIN
  return clamp((2 * Math.atan(Math.tan(half) / aspect) * 180) / Math.PI, SHOWROOM_FOV, MAX_FOV)
}

/** Longest frame step eased, in seconds: the first frame after a quiet spell would jump. */
const MAX_DT = 1 / 30
const LAMP_Y = 0.55
/** Aspect ratio the framings are made for: a narrower view backs off, so the body still fits across. */
const FRAMED_ASPECT = 1.6

const lampFrame = (spec: Pick<VehicleSpec, 'lampY' | 'tailLamps' | 'lamps'>, min: Vec3, max: Vec3): FocusFrame => {
  const headY = spec.lamps?.head.y ?? spec.lampY ?? LAMP_Y
  return { min, max, headY, tailY: spec.lamps?.tail.y ?? spec.tailLamps?.y ?? headY }
}

/** The fitted-out room's box, chassis space. */
const roomOf = (interior: InteriorSpec | undefined): FocusFrame['room'] =>
  interior && { min: { x: interior.min.x, y: interior.floor, z: interior.min.z }, max: { x: interior.max.x, y: interior.ceiling, z: interior.max.z } }

/** Passes of `centerOnScreen`: each corrects what perspective left of the last. */
const CENTER_PASSES = 3

/**
 * Moves the view's target across the screen so that the body's outline, as seen, sits in the middle:
 * the nearer end looms larger, so the box's own center looks off to one side.
 */
const centerOnScreen = (view: OrbitView, corners: readonly Vec3[], fov: number, aspect: number): OrbitView => {
  const cam = new PerspectiveCamera(fov, aspect, 0.1, 200)
  const eye = { x: 0, y: 0, z: 0 }
  const p = new Vector3()
  const side = new Vector3()
  const up = new Vector3()
  const target = { ...view.target }
  for (let pass = 0; pass < CENTER_PASSES; pass++) {
    orbitEye({ ...view, target }, eye)
    cam.position.set(eye.x, eye.y, eye.z)
    cam.up.set(0, orbitUp(view), 0)
    cam.lookAt(target.x, target.y, target.z)
    cam.updateMatrixWorld()
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const c of corners) {
      p.set(c.x, c.y, c.z).project(cam)
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
    const halfH = Math.tan((fov * Math.PI) / 360) * view.distance
    side.set(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(((minX + maxX) / 2) * halfH * aspect)
    up.set(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar(((minY + maxY) / 2) * halfH)
    target.x += side.x + up.x
    target.y += side.y + up.y
    target.z += side.z + up.z
  }
  return { ...view, target }
}

/** What the garage frames now, in showroom space: the body of the tab shown, the part unfolded. */
const currentFocus = (aspect: number, fov: number): OrbitView | null => {
  const { vehicle, trailer, tab, focus } = useGarageStore.getState()
  if (!vehicle) return null
  const onTrailer = tab === 'trailer' && trailer !== null
  const sim: VehicleSim | null | undefined = onTrailer ? trailers[trailer]?.sim : vehicleSims[vehicle]
  const pose = sim ? showroomPoses(sim)[0] : undefined
  if (!pose) return null
  let frame: FocusFrame
  let bounds: { min: Vec3; max: Vec3 }
  if (onTrailer) {
    const spec = trailerSpecs[trailer]
    const { min, max } = bodyBounds(spec)
    bounds = { min, max }
    frame = { ...lampFrame(spec, min, max), room: roomOf(spec.interior) }
  } else {
    const spec = vehicleSpecs[vehicle]
    const { min, max } = bodyBounds(spec)
    bounds = { min, max }
    const { hitch, gooseneck } = fittedHitches[vehicle]
    const shown = hitch ?? gooseneck
    frame = { ...lampFrame(spec, min, max), room: roomOf(spec.interior), hitch: shown?.mount, saddle: shown?.kind.startsWith('fifth') ?? false }
    if (focus === 'hud') frame.hud = hudLayout(spec.cockpit, spec.hud)
  }
  const world = (local: Vec3) => toWorld(pose.p, pose.q, local)
  const view = focusView(focus, frame, 0, world)
  // Seen from the driver's seat: no backing off, whatever the window's shape.
  const fitted = focus === 'hud' ? view : { ...view, distance: view.distance * Math.min(2, Math.max(1, FRAMED_ASPECT / aspect)) }
  if (focus !== 'overview') return fitted
  const { min, max } = bounds
  const corners = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => world({ x, y, z }))))
  return centerOnScreen(fitted, corners, fov, aspect)
}

/**
 * The showroom's orbit camera: eased onto the part unfolded (hitch, lamps), else the whole body;
 * the window drags and zooms it. The showroom renders on demand: a frame per drag, zoom, easing
 * step or change, none while the player reads.
 */
export const ShowroomCamera = () => {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const get = useThree((s) => s.get)
  const tmp = useMemo(() => ({ eye: { x: 0, y: 0, z: 0 }, target: new Vector3(), fov: SHOWROOM_FOV }), [])
  const aspect = useThree((s) => s.viewport.aspect)

  // The field of view to ease to: on a focus, the preview extended or folded, the window resized.
  useEffect(() => {
    const update = () => {
      tmp.fov = showroomFov(aspect)
      invalidate()
    }
    update()
    const offs = [useGarageStore.subscribe((s, prev) => (s.focus !== prev.focus || s.tab !== prev.tab) && update()), useHudStore.subscribe((s, prev) => s.previewExtended !== prev.previewExtended && update())]
    return () => offs.forEach((off) => off())
  }, [aspect, invalidate, tmp])

  useEffect(() => {
    const aspect = () => get().viewport.aspect
    // The overview's framing, made for the showroom's own field of view (a wider one only frames the head-up display).
    const fov = () => SHOWROOM_FOV
    const first = currentFocus(aspect(), fov())
    if (first) garageView.camera = createGarageCamera(first)
    garageView.invalidate = invalidate
    invalidate()
    const off = useGarageStore.subscribe((s, prev) => {
      if (s.focusToken === prev.focusToken && s.tab === prev.tab) return
      const next = currentFocus(aspect(), fov())
      const cam = garageView.camera
      if (next && cam) {
        // Another body: cut to it, then ease onto the part.
        if (s.tab !== prev.tab) garageView.camera = createGarageCamera(next)
        else setGoal(cam, next)
      }
      invalidate()
    })
    return () => {
      off()
      garageView.camera = null
      garageView.invalidate = () => {}
    }
  }, [invalidate, get])

  useFrame((_, delta) => {
    const cam = garageView.camera
    if (!cam) return
    const dt = Math.min(delta, MAX_DT)
    let moving = stepGarageCamera(cam, dt)
    const lens = camera as PerspectiveCamera
    if (lens.fov !== tmp.fov) {
      const gap = tmp.fov - lens.fov
      lens.fov = Math.abs(gap) < 0.05 ? tmp.fov : lens.fov + gap * (1 - Math.exp(-FOV_EASE * dt))
      lens.updateProjectionMatrix()
      moving = true
    }
    const eye = orbitEye(cam.current, tmp.eye)
    camera.position.set(eye.x, eye.y, eye.z)
    // Over the top of the orbit the view turns upside down, not back.
    camera.up.set(0, orbitUp(cam.current), 0)
    const t = cam.current.target
    camera.lookAt(tmp.target.set(t.x, t.y, t.z))
    if (moving) invalidate()
  })

  return null
}
