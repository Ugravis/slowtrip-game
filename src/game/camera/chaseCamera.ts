import { clamp, damp, type Vec3 } from '@/game/core/math'

export interface ChaseSettings {
  /** Starting distance; the wheel zooms between `minDistance` and `maxDistance`, in meters. */
  distance: number
  minDistance: number
  maxDistance: number
  /** Height of the look-at point above the target origin, in meters. */
  targetHeight: number
  /** Higher = camera follows the heading faster. */
  followRate: number
  /** Seconds without look input before the camera swings back behind the vehicle. */
  recenterDelay: number
  /** Minimum camera clearance above the ground, in meters. */
  groundClearance: number
}

export interface ChaseState {
  /** Smoothed vehicle heading followed by the camera, in radians. */
  heading: number
  /** Player orbit offset around the vehicle, in radians; 0 is right behind. */
  orbitYaw: number
  /** Elevation angle, in radians; positive looks down at the vehicle. */
  pitch: number
  /** Camera distance to the look-at point, in meters (zoomed by the player). */
  distance: number
  /** Easing back behind the target at this distance (see `easeBack`), null when not. */
  easeTo: number | null
  idleTime: number
  position: Vec3
  lookAt: Vec3
}

export const DEFAULT_CHASE_SETTINGS: ChaseSettings = {
  distance: 9,
  minDistance: 3.5,
  maxDistance: 25,
  targetHeight: 1.2,
  followRate: 3,
  recenterDelay: 2,
  groundClearance: 0.6,
}

const MIN_PITCH = -0.15
const MAX_PITCH = 1.2
const DEFAULT_PITCH = 0.32
const RECENTER_RATE = 1.5
/** How fast `easeBack` swings the camera behind and zooms it, per second. */
const EASE_RATE = 3
/** `easeBack` is done within these: radians, meters. */
const EASE_DONE_ANGLE = 0.002
const EASE_DONE_DISTANCE = 0.01
/** Vehicle must move faster than this (m/s) for the camera to recenter on its own. */
const RECENTER_MIN_SPEED = 1.5

export const createChaseState = (heading = 0, distance = DEFAULT_CHASE_SETTINGS.distance): ChaseState => ({
  heading,
  orbitYaw: 0,
  pitch: DEFAULT_PITCH,
  distance,
  easeTo: null,
  idleTime: 0,
  position: { x: 0, y: 0, z: 0 },
  lookAt: { x: 0, y: 0, z: 0 },
})

/** Shortest signed angle from `a` to `b`, in [-π, π]. */
export const angleDelta = (a: number, b: number): number => {
  const d = (b - a) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}

export interface ChaseTarget {
  position: Vec3
  heading: number
  speed: number
}

/**
 * Swings the camera smoothly back behind the target, at its starting angle and `distance` (another
 * vehicle taken). The heading already follows smoothly; look or zoom input ends it.
 */
export const easeBack = (state: ChaseState, distance: number): void => {
  state.easeTo = distance
}

/** Third-person orbit camera: follows the heading smoothly, look input orbits, zoom input pulls in or out, stays above ground. */
export const updateChase = (
  state: ChaseState,
  target: ChaseTarget,
  look: { yaw: number; pitch: number; zoom?: number; held?: boolean },
  settings: ChaseSettings,
  groundAt: (x: number, z: number) => number,
  dt: number,
): void => {
  state.heading += angleDelta(state.heading, target.heading) * damp(settings.followRate, dt)

  // Held: the player steers the camera even while still, no recentering.
  const hasLook = look.yaw !== 0 || look.pitch !== 0 || look.held === true
  state.idleTime = hasLook ? 0 : state.idleTime + dt
  state.orbitYaw = angleDelta(0, state.orbitYaw + look.yaw)
  // Mouse up (positive pitch delta) raises the view: lower the camera.
  state.pitch = clamp(state.pitch - look.pitch, MIN_PITCH, MAX_PITCH)
  if (look.zoom) state.distance = clamp(state.distance * Math.exp(look.zoom), settings.minDistance, settings.maxDistance)
  if (hasLook || look.zoom) state.easeTo = null
  if (state.easeTo !== null) {
    const k = damp(EASE_RATE, dt)
    state.orbitYaw -= state.orbitYaw * k
    state.pitch += (DEFAULT_PITCH - state.pitch) * k
    state.distance += (state.easeTo - state.distance) * k
    if (
      Math.abs(state.orbitYaw) < EASE_DONE_ANGLE &&
      Math.abs(state.pitch - DEFAULT_PITCH) < EASE_DONE_ANGLE &&
      Math.abs(state.distance - state.easeTo) < EASE_DONE_DISTANCE
    ) {
      state.orbitYaw = 0
      state.pitch = DEFAULT_PITCH
      state.distance = state.easeTo
      state.easeTo = null
    }
  }
  if (state.idleTime > settings.recenterDelay && Math.abs(target.speed) > RECENTER_MIN_SPEED) {
    state.orbitYaw *= 1 - damp(RECENTER_RATE, dt)
  }

  const yaw = state.heading + state.orbitYaw
  const flat = Math.cos(state.pitch) * state.distance
  const t = target.position
  state.lookAt.x = t.x
  state.lookAt.y = t.y + settings.targetHeight
  state.lookAt.z = t.z
  const p = state.position
  // Behind = opposite of the forward vector (-sin, -cos).
  p.x = t.x + Math.sin(yaw) * flat
  p.z = t.z + Math.cos(yaw) * flat
  p.y = Math.max(state.lookAt.y + Math.sin(state.pitch) * state.distance, groundAt(p.x, p.z) + settings.groundClearance)
}
