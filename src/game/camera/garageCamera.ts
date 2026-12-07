import { clamp, type Vec3 } from '@/game/core/math'

/**
 * Orbit around a world point: `yaw` 0 looks from +Z (a vehicle's rear when it faces -Z, its heading 0),
 * `pitch` above the horizon, `distance` from the target. Angles in radians.
 */
export interface OrbitView {
  yaw: number
  pitch: number
  distance: number
  target: Vec3
  /** Closest zoom, if nearer than `MIN_DISTANCE` (seated in the cab). */
  minDistance?: number
}

export interface GarageCameraState {
  current: OrbitView
  goal: OrbitView
}

/** What the garage frames: the whole body, the hitch, the head or tail lamps, the fit-out room, the head-up display. */
export type GarageFocus = 'overview' | 'hitch' | 'head' | 'tail' | 'fitout' | 'hud'

/** Chassis-space features of the body framed. */
export interface FocusFrame {
  min: Vec3
  max: Vec3
  /** Coupling point of the rear hitch (or the gooseneck ball), if any. */
  hitch?: Vec3
  /** The hitch is a fifth wheel: seen from higher up. */
  saddle?: boolean
  headY: number
  tailY: number
  /** The fitted-out room, if any. */
  room?: { min: Vec3; max: Vec3 }
  /** The head-up display as the driver sees it: their eyes, its distance from them, how far down it stands. */
  hud?: { eye: Vec3; radius: number; pitch: number }
}

export const MIN_DISTANCE = 1.5
export const MAX_DISTANCE = 40
/** Radians per pixel dragged. */
export const DRAG_SPEED = 0.008
/** Easing rate toward the goal, per second. */
const EASE = 7
const SETTLED = 1e-3

const copyView = (v: OrbitView): OrbitView => ({ yaw: v.yaw, pitch: v.pitch, distance: v.distance, target: { ...v.target }, minDistance: v.minDistance })

export const createGarageCamera = (view: OrbitView): GarageCameraState => ({ current: copyView(view), goal: copyView(view) })

/**
 * The view framing `focus` of a body whose chassis stands at `origin` heading `heading` (yaw, radians,
 * 0 facing -Z). `toWorld` maps a chassis-space point to world space.
 */
export const focusView = (focus: GarageFocus, frame: FocusFrame, heading: number, toWorld: (local: Vec3) => Vec3): OrbitView => {
  const { min, max } = frame
  const width = max.x - min.x
  const length = max.z - min.z
  const height = max.y - min.y
  const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 }
  const lamp = Math.max(2.5, width * 1.1 + 1.5)
  const local = (yaw: number, pitch: number, distance: number, target: Vec3): OrbitView => ({ yaw: yaw + heading, pitch, distance, target: toWorld(target) })
  const room = focus === 'fitout' ? frame.room : undefined
  if (room) {
    const c = { x: (room.min.x + room.max.x) / 2, y: (room.min.y + room.max.y) / 2, z: (room.min.z + room.max.z) / 2 }
    // From above and the doorway's side, down into the room.
    return local(Math.PI / 2 - 0.3, 0.95, Math.max(4, Math.hypot(room.max.z - room.min.z, room.max.x - room.min.x) * 1.5), c)
  }
  const hud = focus === 'hud' ? frame.hud : undefined
  if (hud) {
    // From the driver's eyes, onto the display's center.
    const target = { x: hud.eye.x, y: hud.eye.y - hud.radius * Math.sin(hud.pitch), z: hud.eye.z - hud.radius * Math.cos(hud.pitch) }
    return { ...local(0, hud.pitch, hud.radius, target), minDistance: hud.radius }
  }
  switch (focus) {
    case 'hitch':
      if (frame.hitch) return local(0.55, frame.saddle ? 0.75 : 0.3, frame.saddle ? 5 : 4, frame.hitch)
      return local(0.55, 0.3, lamp, { x: 0, y: frame.tailY, z: max.z })
    case 'head':
      return local(Math.PI - 0.4, 0.12, lamp, { x: 0, y: frame.headY, z: min.z })
    case 'tail':
      return local(0.4, 0.12, lamp, { x: 0, y: frame.tailY, z: max.z })
    default:
      // Low, near eye level: the vehicle looms.
      return local(Math.PI - 0.75, 0.12, Math.hypot(length, width, height) * 0.95 + 1.5, center)
  }
}

/** Sends the camera toward `view`, the shorter way round (in yaw and in pitch: the orbit has no stop). */
export const setGoal = (state: GarageCameraState, view: OrbitView): void => {
  const { current, goal } = state
  goal.yaw = current.yaw + wrap(view.yaw - current.yaw)
  goal.pitch = current.pitch + wrap(view.pitch - current.pitch)
  goal.minDistance = view.minDistance
  goal.distance = clamp(view.distance, Math.min(MIN_DISTANCE, view.minDistance ?? MIN_DISTANCE), MAX_DISTANCE)
  Object.assign(goal.target, view.target)
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Orbits by a drag of `dx`, `dy` pixels: immediate, no easing, no limit (over the top and under the floor). */
export const dragOrbit = (state: GarageCameraState, dx: number, dy: number): void => {
  for (const v of [state.current, state.goal]) {
    v.yaw -= dx * DRAG_SPEED
    v.pitch += dy * DRAG_SPEED
  }
}

/** Zooms by `factor` (above 1 moves away). */
export const zoomOrbit = (state: GarageCameraState, factor: number): void => {
  const { goal } = state
  goal.distance = clamp(goal.distance * factor, Math.min(MIN_DISTANCE, goal.minDistance ?? MIN_DISTANCE), MAX_DISTANCE)
}

/** Eases the camera toward its goal; returns whether it still moves. */
export const stepGarageCamera = (state: GarageCameraState, dt: number): boolean => {
  const { current: c, goal: g } = state
  const k = 1 - Math.exp(-EASE * dt)
  c.yaw += (g.yaw - c.yaw) * k
  c.pitch += (g.pitch - c.pitch) * k
  c.distance += (g.distance - c.distance) * k
  c.target.x += (g.target.x - c.target.x) * k
  c.target.y += (g.target.y - c.target.y) * k
  c.target.z += (g.target.z - c.target.z) * k
  const gap =
    Math.abs(g.yaw - c.yaw) + Math.abs(g.pitch - c.pitch) + Math.abs(g.distance - c.distance) / 10 + Math.hypot(g.target.x - c.target.x, g.target.y - c.target.y, g.target.z - c.target.z) / 10
  if (gap > SETTLED) return true
  Object.assign(c, copyView(g))
  return false
}

/** Camera up of `view`: upside down past the top or the bottom of the orbit. */
export const orbitUp = (view: OrbitView): 1 | -1 => (Math.cos(view.pitch) >= 0 ? 1 : -1)

/** Camera position of `view`, written into `out`. */
export const orbitEye = (view: OrbitView, out: Vec3): Vec3 => {
  const flat = Math.cos(view.pitch) * view.distance
  out.x = view.target.x + Math.sin(view.yaw) * flat
  out.y = view.target.y + Math.sin(view.pitch) * view.distance
  out.z = view.target.z + Math.cos(view.yaw) * flat
  return out
}
