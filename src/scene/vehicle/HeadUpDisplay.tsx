import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  Box3,
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  Plane,
  PlaneGeometry,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Group,
  type Intersection,
  type Mesh,
} from 'three'
import { inputManager } from '@/game/input'
import {
  HUD_BUTTON_SIZE,
  HUD_SIDE_WIDTH,
  HUD_WIDTH,
  REVERSE,
  averageFlow,
  hudArcs,
  hudButtonAt,
  hudDriveReadout,
  hudLayout,
  hudReadout,
  hudTerrainReadout,
  sameReadout,
  type CockpitSpec,
  type HudAnchor,
  type HudDriveReadout,
  type HudLayout,
  type HudTerrainReadout,
  type VehicleUnitId,
} from '@/game/vehicle'
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { useT } from '@/i18n'
import { useFitStore } from '@/state/fitStore'
import { hudExtended, toggleHudExtended, useHudStore } from '@/state/hudStore'
import { vehicleSpecs } from '@/state/liveSpecs'
import { vehicleTrip } from '@/state/statsStore'
import { vehicleTelemetry, useVehicleStore } from '@/state/vehicleStore'
import { BUTTON_GRID, GRID_HEIGHT, drawButton, drawDrive, drawMain, drawTerrain, type HudHit, type HudSetting } from './hudDraw'

/** Readings checked this often, in seconds; a panel is redrawn only when one of its printed values changes. */
const POLL = 0.1
/** Columns of a curved panel. */
const SEGMENTS = 10
const OPACITY = 0.9
/** The side panels slide out (or back) along the curve in this many seconds. */
const OPEN_TIME = 0.3
/** Share of a side panel's travel over which it fades in, from the moment it shows past the cut: all of it. */
const FADE_SPAN = 1
/** Extend button: dim at rest, full when the pointer is on it. */
const BUTTON_OPACITY = { rest: 0.55, hover: 1 }
/** Reach around the button, in screen pixels: a finger is wider than the cursor. */
const BUTTON_PAD = { mouse: 4, touch: 14 }
/** Reach around a driveline badge, on the panel's grid. */
const BADGE_PAD = { mouse: 0, touch: 24 }

/** Presses on the 3D view only: the canvas, or the touch look layer above it. */
const onView = (e: PointerEvent, canvas: HTMLCanvasElement): boolean =>
  e.target === canvas || (e.target instanceof HTMLElement && e.target.classList.contains('touch-look'))
/** The mouse is the scene's: the center dot aims. */
const captured = (canvas: HTMLCanvasElement): boolean => document.pointerLockElement === canvas || inputManager.softLocked
/** Where a press aims, in client pixels: the center dot while the mouse is captured, else the pointer. */
const aimOf = (canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }): { x: number; y: number } => {
  if (!captured(canvas)) return { x: e.clientX, y: e.clientY }
  const rect = canvas.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/**
 * A strip on the display's curve, centered straight ahead (the mesh turns it to its place), `lift` above the
 * panels' center line; in the display's frame: origin at the eyes, tipped to face them. UVs over its whole canvas.
 */
const createGeometry = (l: HudLayout, arc: number, height: number, lift = 0) => {
  const g = new PlaneGeometry(1, 1, SEGMENTS, 1)
  const p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) * arc
    p.setXYZ(i, Math.sin(a) * l.radius, p.getY(i) * height + lift, -Math.cos(a) * l.radius)
  }
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

/**
 * A panel's canvas, its texture and material; half the pixels on touch devices (mid-range mobiles). Drawn in
 * white, tinted by the material's `color` (the garage's ink): a new color redraws nothing.
 */
const usePanelAssets = (gridWidth: number, gridHeight: number, opacity: number, color: string) => {
  const touch = useIsTouchDevice()
  const assets = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.height = touch ? gridHeight / 2 : gridHeight
    canvas.width = Math.round((canvas.height * gridWidth) / gridHeight)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    // Shrunk about three times on screen: mipmaps keep the thin lines steady.
    texture.minFilter = LinearMipmapLinearFilter
    const material = new MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false })
    return { ctx: canvas.getContext('2d')!, texture, material }
  }, [touch, gridWidth, gridHeight, opacity])
  useEffect(
    () => () => {
      assets.texture.dispose()
      assets.material.dispose()
    },
    [assets],
  )
  useEffect(() => {
    assets.material.color.set(color)
  }, [assets, color])
  return assets
}

interface ScreenProps<R extends object> {
  layout: HudLayout
  /** Angular width, and the angle it stands at (the side panels' is moved by the display). */
  arc: number
  center?: number
  /** Panel width in meters. */
  width: number
  /** The panel's group, moved by the display (the side panels slide). */
  groupRef?: RefObject<Group | null>
  /** Cut away on its negative side, world space (a side panel shows only once out of the main one). */
  clip?: Plane
  /** Drawn over everything, the cab included (a side panel stays whole across a windscreen pillar): an x-ray. */
  xray?: boolean
  read: () => R
  draw: (ctx: CanvasRenderingContext2D, readout: R) => void
  color: string
}

/** One panel: a mesh and its canvas texture, redrawn only when what it prints changes (checked ten times a second), never while hidden. */
const Screen = <R extends object>({ layout, arc, center = 0, width, groupRef, clip, xray = false, read, draw, color }: ScreenProps<R>) => {
  const assets = usePanelAssets(Math.round((GRID_HEIGHT * width) / layout.height), GRID_HEIGHT, OPACITY, color)
  const geometry = useMemo(() => createGeometry(layout, arc, layout.height), [layout, arc])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => {
    assets.material.clippingPlanes = clip ? [clip] : null
  }, [assets, clip])
  useEffect(() => {
    assets.material.depthTest = !xray
  }, [assets, xray])
  const ownRef = useRef<Group>(null)
  const ref = groupRef ?? ownRef

  // A new canvas or drawing (labels in another language): redraw at once.
  const state = useMemo(() => ({ wait: 0, shown: null as R | null }), [assets, draw])
  useFrame((_, dt) => {
    state.wait -= dt
    if (state.wait > 0 || ref.current?.visible === false) return
    state.wait = POLL
    const r = read()
    if (state.shown && sameReadout(state.shown, r)) return
    state.shown = r
    draw(assets.ctx, r)
    assets.texture.needsUpdate = true
  })

  // Drawn after the glass (which writes no depth), the steering wheel still in front of it.
  return (
    <group ref={ref} rotation-y={-center}>
      <mesh geometry={geometry} material={assets.material} renderOrder={2} />
    </group>
  )
}

/**
 * Extend button beside the display's top right corner (moved by the display as the right panel slides). Pressed like a winch anchor: where the cursor is,
 * or at the center dot while the mouse is captured, or under a finger. Brightens while aimed at.
 */
const ExtendButton = ({ layout, arc, center, lift, meshRef, color, preview }: { layout: HudLayout; arc: number; center: number; lift: number; meshRef: RefObject<Mesh | null>; color: string; preview: boolean }) => {
  const assets = usePanelAssets(BUTTON_GRID, BUTTON_GRID, BUTTON_OPACITY.rest, color)
  const geometry = useMemo(() => createGeometry(layout, arc, HUD_BUTTON_SIZE, lift), [layout, arc, lift])
  useEffect(() => () => geometry.dispose(), [geometry])
  const extended = useHudStore((s) => hudExtended(s, preview))
  useEffect(() => {
    drawButton(assets.ctx, extended)
    assets.texture.needsUpdate = true
  }, [assets, extended])

  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const state = useMemo(() => ({ box: new Box3(), corner: new Vector3(), screen: { left: 0, right: 0, top: 0, bottom: 0 }, pointer: null as { x: number; y: number } | null, hovered: false }), [])

  /** The button's bounds on screen, in client pixels, from its box's corners. */
  const updateScreenBox = (): void => {
    const mesh = meshRef.current
    if (!mesh) return
    const rect = canvas.getBoundingClientRect()
    const s = state.screen
    s.left = s.top = Infinity
    s.right = s.bottom = -Infinity
    state.box.copy(geometry.boundingBox!)
    for (let i = 0; i < 8; i++) {
      const c = state.corner.set(i & 1 ? state.box.max.x : state.box.min.x, i & 2 ? state.box.max.y : state.box.min.y, i & 4 ? state.box.max.z : state.box.min.z)
      c.applyMatrix4(mesh.matrixWorld).project(camera)
      const x = rect.left + ((c.x + 1) / 2) * rect.width
      const y = rect.top + ((1 - c.y) / 2) * rect.height
      s.left = Math.min(s.left, x)
      s.right = Math.max(s.right, x)
      s.top = Math.min(s.top, y)
      s.bottom = Math.max(s.bottom, y)
    }
  }
  const aimAt = (e?: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const from = e ?? (captured(canvas) ? { clientX: 0, clientY: 0 } : null)
    if (from) return aimOf(canvas, from)
    return state.pointer
  }
  const hits = (p: { x: number; y: number } | null, pad: number): boolean => {
    const s = state.screen
    return p !== null && p.x >= s.left - pad && p.x <= s.right + pad && p.y >= s.top - pad && p.y <= s.bottom + pad
  }

  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      if (!onView(e, canvas) || (e.pointerType !== 'touch' && e.button !== 0)) return
      updateScreenBox()
      if (!hits(aimAt(e), e.pointerType === 'touch' ? BUTTON_PAD.touch : BUTTON_PAD.mouse)) return
      // Taken: no camera look, no mouse capture.
      e.stopImmediatePropagation()
      e.preventDefault()
      toggleHudExtended(preview)
    }
    const onMove = (e: PointerEvent): void => {
      state.pointer = e.pointerType === 'touch' || !onView(e, canvas) ? null : { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      if (state.hovered) canvas.style.cursor = ''
    }
  }, [camera, canvas, preview])

  useFrame(() => {
    updateScreenBox()
    const hovered = hits(aimAt(), BUTTON_PAD.mouse)
    if (hovered === state.hovered) return
    state.hovered = hovered
    assets.material.opacity = hovered ? BUTTON_OPACITY.hover : BUTTON_OPACITY.rest
    if (!captured(canvas)) canvas.style.cursor = hovered ? 'pointer' : ''
  })

  return <mesh ref={meshRef} geometry={geometry} material={assets.material} rotation-y={-center} renderOrder={2} />
}

/**
 * The left panel's driveline badges, switched by a press on them: where the cursor is, at the center dot
 * while the mouse is captured, or under a finger. Only once the panel is fully out. One ray against the
 * panel's few triangles, on a press or a mouse move only.
 */
const DriveBadges = ({ panelRef, hits, gridWidth, ready }: { panelRef: RefObject<Group | null>; hits: HudHit[]; gridWidth: number; ready: () => boolean }) => {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const tools = useMemo(() => ({ ray: new Raycaster(), ndc: new Vector2(), found: [] as Intersection[], hovered: false }), [])

  useEffect(() => {
    const settingAt = (x: number, y: number, pad: number): HudSetting | null => {
      const panel = panelRef.current
      if (!panel?.visible || !ready()) return null
      const rect = canvas.getBoundingClientRect()
      tools.ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
      tools.ray.setFromCamera(tools.ndc, camera)
      tools.found.length = 0
      tools.ray.intersectObject(panel, true, tools.found)
      const uv = tools.found[0]?.uv
      if (!uv) return null
      const gx = uv.x * gridWidth
      const gy = (1 - uv.y) * GRID_HEIGHT
      return hits.find((h) => gx >= h.x - pad && gx <= h.x + h.w + pad && gy >= h.y - pad && gy <= h.y + h.h + pad)?.setting ?? null
    }
    const onDown = (e: PointerEvent): void => {
      if (!onView(e, canvas) || (e.pointerType !== 'touch' && e.button !== 0)) return
      const aim = aimOf(canvas, e)
      const setting = settingAt(aim.x, aim.y, e.pointerType === 'touch' ? BADGE_PAD.touch : BADGE_PAD.mouse)
      if (!setting) return
      // Taken: no camera look, no mouse capture.
      e.stopImmediatePropagation()
      e.preventDefault()
      const { vehicles, active, setDrivetrain } = useVehicleStore.getState()
      setDrivetrain({ [setting]: !vehicles[active][setting] })
    }
    const onMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch' || captured(canvas)) return
      const hovered = onView(e, canvas) && settingAt(e.clientX, e.clientY, BADGE_PAD.mouse) !== null
      if (hovered === tools.hovered) return
      tools.hovered = hovered
      canvas.style.cursor = hovered ? 'pointer' : ''
    }
    window.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      if (tools.hovered) canvas.style.cursor = ''
    }
  }, [camera, canvas, panelRef, hits, gridWidth, ready, tools])

  return null
}

interface Props {
  id: VehicleUnitId
  cockpit: CockpitSpec
  anchor?: HudAnchor
  /** Shown in the garage, rendered on demand: asks for frames while the side panels slide. */
  preview?: boolean
}

/** Eased 0 to 1. */
const smoothstep = (t: number): number => t * t * (3 - 2 * t)

/**
 * Head-up display above the dashboard, in the driver's own view. Main panel: speed, distance covered,
 * average draw, fuel in cells, parking brake, engine and headlight lamps. Extended (the button beside it,
 * see `useHudStore`): the driveline on its left, the ground's slope and the tires on its right, sliding out
 * from behind it on the same curve, drawn over the cab (x-ray); the left panel's driveline badges switch on a press. One mesh and one
 * canvas texture per panel, the hidden ones neither drawn nor redrawn.
 * Mounted only while the driver looks through their own eyes.
 */
export const HeadUpDisplay = ({ id, cockpit, anchor, preview = false }: Props) => {
  const t = useT()
  const color = useFitStore((s) => s.vehicles[id].hudColor)
  const invalidate = useThree((s) => s.invalidate)
  const layout = useMemo(() => hudLayout(cockpit, anchor), [cockpit, anchor])
  const arcs = useMemo(() => hudArcs(layout), [layout])
  const displayRef = useRef<Group>(null)
  const leftRef = useRef<Group>(null)
  const rightRef = useRef<Group>(null)
  const buttonRef = useRef<Mesh>(null)
  const motion = useMemo(() => ({ open: hudExtended(useHudStore.getState(), preview) ? 1 : 0, shown: -1 }), [preview])
  // Where the side panels show from: their places' inner edges, a gap past the main panel's ends; in the
  // display's frame (planes through the eyes' vertical axis), and in the world.
  const clips = useMemo(() => {
    const m = -(arcs.left.center + arcs.left.arc / 2)
    return {
      left: { local: new Plane(new Vector3(-Math.cos(m), 0, Math.sin(m)), 0), world: new Plane() },
      right: { local: new Plane(new Vector3(Math.cos(m), 0, Math.sin(m)), 0), world: new Plane() },
    }
  }, [arcs])
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.localClippingEnabled = true
  }, [gl])
  // Rendered on demand: the button's press starts the slide.
  useEffect(() => (preview ? useHudStore.subscribe(() => invalidate()) : undefined), [preview, invalidate])

  // Side panels: sliding out from behind the main panel's ends, shown only once a gap past them, fading in;
  // the reverse to close. The button rides the right panel's outer edge.
  useFrame((_, dt) => {
    const target = hudExtended(useHudStore.getState(), preview) ? 1 : 0
    const step = dt / OPEN_TIME
    motion.open = target > motion.open ? Math.min(target, motion.open + step) : Math.max(target, motion.open - step)
    if (preview && motion.open !== target) invalidate()
    const display = displayRef.current
    // The cuts follow the vehicle while a side panel shows.
    if (display && motion.open > 0) {
      display.updateWorldMatrix(true, false)
      clips.left.world.copy(clips.left.local).applyMatrix4(display.matrixWorld)
      clips.right.world.copy(clips.right.local).applyMatrix4(display.matrixWorld)
    }
    if (motion.open === motion.shown) return
    motion.shown = motion.open
    const e = smoothstep(motion.open)
    let rightEdge = arcs.main.arc / 2
    // The cut's angle from straight ahead: the side panels' places' inner edge.
    const clipAt = -(arcs.left.center + arcs.left.arc / 2)
    for (const [ref, arc] of [
      [leftRef, arcs.left],
      [rightRef, arcs.right],
    ] as const) {
      // Tucked: wholly behind the main panel, its outer edge on the main panel's.
      const start = Math.sign(arc.center) * (arcs.main.arc / 2 - arc.arc / 2)
      const center = start + (arc.center - start) * e
      if (arc === arcs.right) rightEdge = center + arc.arc / 2
      const group = ref.current
      if (!group) continue
      group.visible = e > 0
      group.rotation.y = -center
      const mesh = group.children[0] as Mesh | undefined
      // Fades in only once out past the cut: the travel's first part is hidden behind the main panel.
      const shows = (clipAt - (arcs.main.arc / 2)) / Math.abs(arc.center - start)
      const fade = Math.min(1, Math.max(0, (e - shows) / ((1 - shows) * FADE_SPAN)))
      if (mesh) (mesh.material as MeshBasicMaterial).opacity = OPACITY * smoothstep(fade)
    }
    if (buttonRef.current) buttonRef.current.rotation.y = -hudButtonAt(layout, rightEdge)
  })

  const readMain = () => {
    const trip = vehicleTrip(id)
    const tele = vehicleTelemetry
    const toggles = useVehicleStore.getState().vehicles[id]
    return hudReadout({
      speed: tele.speed,
      distance: trip.distance,
      averageFlow: averageFlow(trip),
      fuelLevel: tele.fuelLevel,
      fuelCapacity: tele.fuelCapacity,
      handbrake: toggles.handbrake,
      lights: toggles.lights,
      engineRunning: tele.engineRunning,
      blockedByHandbrake: tele.blockedByHandbrake,
      blockedByEngine: tele.blockedByEngine,
      time: performance.now() / 1000,
    })
  }
  const readDrive = () => {
    const spec = vehicleSpecs[id]
    const toggles = useVehicleStore.getState().vehicles[id]
    const { rpm, gear } = vehicleTelemetry
    const hydro = spec.kind === 'tracked' && spec.transmission.kind === 'hydrostatic'
    return hudDriveReadout(gear === REVERSE ? 'R' : hydro ? 'F' : String(gear + 1), rpm, spec.gearbox.maxRpm, {
      allWheelDrive: spec.driveline.allWheelDrive ? toggles.allWheelDrive : null,
      diffLock: spec.driveline.diffLock ? toggles.diffLock : null,
      lowRange: spec.gearbox.lowRange ? toggles.lowRange : null,
    })
  }
  // Badges of the left panel as last drawn: what a press on it switches.
  const badgeHits = useMemo<HudHit[]>(() => [], [])
  const drawDriveHits = useMemo(() => (ctx: CanvasRenderingContext2D, r: HudDriveReadout) => drawDrive(ctx, r, badgeHits), [badgeHits])
  const opened = useMemo(() => () => motion.open === 1, [motion])
  const readTerrain = () => hudTerrainReadout(vehicleTelemetry.pitch, vehicleTelemetry.roll, vehicleTelemetry.tirePressure)
  const pitchLabel = t('attitude.pitch')
  const rollLabel = t('attitude.roll')
  const drawTerrainLabeled = useMemo(
    () => (ctx: CanvasRenderingContext2D, r: HudTerrainReadout) => drawTerrain(ctx, r, pitchLabel, rollLabel),
    [pitchLabel, rollLabel],
  )

  // The display's frame: at the eyes, tipped down to face them.
  return (
    <>
      <group ref={displayRef} position={[layout.eye.x, layout.eye.y, layout.eye.z]} rotation-x={-layout.pitch}>
        <Screen layout={layout} arc={arcs.main.arc} width={HUD_WIDTH} read={readMain} draw={drawMain} color={color} />
        <Screen layout={layout} arc={arcs.left.arc} width={HUD_SIDE_WIDTH} groupRef={leftRef} clip={clips.left.world} xray read={readDrive} draw={drawDriveHits} color={color} />
        <Screen layout={layout} arc={arcs.right.arc} width={HUD_SIDE_WIDTH} groupRef={rightRef} clip={clips.right.world} xray read={readTerrain} draw={drawTerrainLabeled} color={color} />
        <ExtendButton layout={layout} arc={arcs.button.arc} center={arcs.button.center} lift={arcs.buttonLift} meshRef={buttonRef} color={color} preview={preview} />
        <DriveBadges panelRef={leftRef} hits={badgeHits} gridWidth={Math.round((GRID_HEIGHT * HUD_SIDE_WIDTH) / layout.height)} ready={opened} />
      </group>
    </>
  )
}
