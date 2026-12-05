import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Vector3 } from 'three'
import { createGarageCamera, focusView, orbitEye, orbitUp, setGoal, stepGarageCamera, type FocusFrame, type OrbitView } from '@/game/camera/garageCamera'
import type { Vec3 } from '@/game/core/math'
import { TRAILERS } from '@/game/trailer'
import { VEHICLES, bodyBounds, type VehicleSpec, type VehicleSim } from '@/game/vehicle'
import { toWorld } from '@/game/vehicle/attitude'
import { fittedHitches } from '@/state/fitStore'
import { garageView, useGarageStore } from '@/state/garageStore'
import { trailers, vehicleSims } from '@/state/trailerStore'
import { showroomPoses } from './showroomPoses'

/** Longest frame step eased, in seconds: the first frame after a quiet spell would jump. */
const MAX_DT = 1 / 30
const LAMP_Y = 0.55
/** Aspect ratio the framings are made for: a narrower view backs off, so the body still fits across. */
const FRAMED_ASPECT = 1.6

const lampFrame = (spec: Pick<VehicleSpec, 'lampY' | 'tailLamps'>, min: Vec3, max: Vec3): FocusFrame => {
  const headY = spec.lampY ?? LAMP_Y
  return { min, max, headY, tailY: spec.tailLamps?.y ?? headY }
}

/** What the garage frames now, in showroom space: the body of the tab shown, the part unfolded. */
const currentFocus = (aspect: number): OrbitView | null => {
  const { vehicle, trailer, tab, focus } = useGarageStore.getState()
  if (!vehicle) return null
  const onTrailer = tab === 'trailer' && trailer !== null
  const sim: VehicleSim | null | undefined = onTrailer ? trailers[trailer]?.sim : vehicleSims[vehicle]
  const pose = sim ? showroomPoses(sim)[0] : undefined
  if (!pose) return null
  let frame: FocusFrame
  if (onTrailer) {
    const spec = TRAILERS[trailer].spec
    const { min, max } = bodyBounds(spec)
    frame = lampFrame(spec, min, max)
  } else {
    const spec = VEHICLES[vehicle].spec
    const { min, max } = bodyBounds(spec)
    const { hitch, gooseneck } = fittedHitches[vehicle]
    const shown = hitch ?? gooseneck
    frame = { ...lampFrame(spec, min, max), hitch: shown?.mount, saddle: shown?.kind.startsWith('fifth') ?? false }
  }
  const view = focusView(focus, frame, 0, (local) => toWorld(pose.p, pose.q, local))
  return { ...view, distance: view.distance * Math.min(2, Math.max(1, FRAMED_ASPECT / aspect)) }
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
  const tmp = useMemo(() => ({ eye: { x: 0, y: 0, z: 0 }, target: new Vector3() }), [])

  useEffect(() => {
    const aspect = () => get().viewport.aspect
    const first = currentFocus(aspect())
    if (first) garageView.camera = createGarageCamera(first)
    garageView.invalidate = invalidate
    invalidate()
    const off = useGarageStore.subscribe((s, prev) => {
      if (s.focusToken === prev.focusToken && s.tab === prev.tab) return
      const next = currentFocus(aspect())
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
    const moving = stepGarageCamera(cam, Math.min(delta, MAX_DT))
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
