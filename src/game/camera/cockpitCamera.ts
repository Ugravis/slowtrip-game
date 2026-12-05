import { clamp, damp, smoothstep, type Vec3 } from '@/game/core/math'

/** Head rotation relative to the chassis, in radians; 0 / 0 looks straight ahead, positive yaw to the left. */
export interface CockpitLook {
  yaw: number
  pitch: number
  idleTime: number
}

/** Right: the driver twists round in the seat to see out the back. Left: head out of the window, looking back along the side. */
const YAW_RIGHT = 2.95
const YAW_LEFT = 2.8
const PITCH_MIN = -1.1
const PITCH_MAX = 0.9
/** Seconds without look input before the head turns back to the road, when moving. */
const RECENTER_DELAY = 2
const RECENTER_RATE = 2
/** Vehicle must move faster than this (m/s) for the head to recenter on its own. */
const RECENTER_MIN_SPEED = 1.5

export const createCockpitLook = (): CockpitLook => ({ yaw: 0, pitch: 0, idleTime: 0 })

/** Driver's head: look input turns it within neck limits; it faces the road again once driving. */
export const updateCockpitLook = (state: CockpitLook, look: { yaw: number; pitch: number; held?: boolean }, speed: number, dt: number): void => {
  // Held: the player steers the head even while still, no recentering.
  const hasLook = look.yaw !== 0 || look.pitch !== 0 || look.held === true
  state.idleTime = hasLook ? 0 : state.idleTime + dt
  state.yaw = clamp(state.yaw + look.yaw, -YAW_RIGHT, YAW_LEFT)
  state.pitch = clamp(state.pitch + look.pitch, PITCH_MIN, PITCH_MAX)
  if (state.idleTime > RECENTER_DELAY && Math.abs(speed) > RECENTER_MIN_SPEED) {
    const k = 1 - damp(RECENTER_RATE, dt)
    state.yaw *= k
    state.pitch *= k
  }
}

/** Where the eyes can go, chassis space: the head's turning point and the driver's window. */
export interface CockpitHead {
  /** Neck pivot (see `neckPivot`). */
  neck: Vec3
  /** Eyes from the neck pivot, head facing ahead (see `EYE_FROM_NECK`). */
  eye: Vec3
  /** The driver's side of the cab (chassis X, left side). */
  windowX: number
}

/** Leaning toward the wheel when looking down, at the pitch limit. */
const LEAN_DOWN = { y: -0.03, z: -0.07 }
/** Twisting round toward the cab's middle to look back over the right shoulder. */
const TWIST = { x: 0.26, y: 0.03, z: 0.05 }
/** Head out of the window: past the cab side, a little forward and down. */
const OUT_OF_WINDOW = { x: 0.2, y: -0.04, z: -0.08 }

/**
 * Eyes in chassis space for a head turned by `look`. The head turns about the neck, but pitch leaves
 * the eyes ahead of the chest (the driver leans in to look down) so the view never enters the body.
 * Far right, the driver twists round past the right shoulder; far left, the head goes out of the window.
 */
export const cockpitEyeAt = (head: CockpitHead, look: Pick<CockpitLook, 'yaw' | 'pitch'>, out: Vec3): Vec3 => {
  const down = clamp(-look.pitch / -PITCH_MIN, 0, 1)
  const ey = head.eye.y + LEAN_DOWN.y * down
  const ez = head.eye.z + LEAN_DOWN.z * down
  // Yaw only: forward is -Z, positive yaw turns left.
  const c = Math.cos(look.yaw)
  const s = Math.sin(look.yaw)
  out.x = head.neck.x + head.eye.x * c + ez * s
  out.y = head.neck.y + ey
  out.z = head.neck.z - head.eye.x * s + ez * c
  const twist = smoothstep(1.2, 2.7, -look.yaw)
  out.x += TWIST.x * twist
  out.y += TWIST.y * twist
  out.z += TWIST.z * twist
  const lean = smoothstep(1.4, 2.5, look.yaw)
  out.x += (head.windowX - OUT_OF_WINDOW.x - out.x) * lean
  out.y += OUT_OF_WINDOW.y * lean
  out.z += OUT_OF_WINDOW.z * lean
  return out
}
