import { clamp, damp, type Vec3 } from '@/game/core/math'
import type { InputFrame } from '@/game/input'

export interface WalkState {
  /** Feet position, in meters. */
  position: Vec3
  /** Horizontal velocity is smoothed; vertical velocity is gravity and jumps. */
  velocity: Vec3
  /** Rotation around Y in radians; 0 looks toward -Z. */
  yaw: number
  /** Rotation around X in radians; positive looks up. */
  pitch: number
  grounded: boolean
}

export interface WalkSettings {
  /** Walking speed in m/s. */
  walkSpeed: number
  /** Sprinting speed (Shift) in m/s. */
  sprintSpeed: number
  /** Higher = snappier start/stop on the ground. */
  responsiveness: number
  /** Fraction of the ground responsiveness kept in the air. */
  airControl: number
  /** Take-off speed of a jump, in m/s. */
  jumpSpeed: number
  gravity: number
  /** Gravity multiplier on the way down: a game-like fall, quick after a jump or a flight. */
  fallGravity: number
  /** Eye height above the feet, in meters. */
  eyeHeight: number
}

export const DEFAULT_WALK_SETTINGS: WalkSettings = {
  walkSpeed: 3.4,
  sprintSpeed: 8,
  responsiveness: 12,
  airControl: 0.15,
  jumpSpeed: 4.2,
  gravity: 9.81,
  fallGravity: 2.5,
  eyeHeight: 1.65,
}

const PITCH_LIMIT = Math.PI / 2 - 0.01
/** Falling speed cap, in m/s. */
const TERMINAL_SPEED = 50

export const createWalkState = (position: Vec3, yaw = 0, pitch = 0): WalkState => ({
  position: { ...position },
  velocity: { x: 0, y: 0, z: 0 },
  yaw,
  pitch,
  grounded: false,
})

/**
 * First-person walk: look input turns the head, movement follows the yaw only.
 * Returns the desired displacement for this frame; the caller resolves it against
 * the world (character controller) and reports back with `applyWalkMove`.
 */
export const walkIntent = (state: WalkState, input: InputFrame, settings: WalkSettings, dt: number): Vec3 => {
  state.yaw += input.lookYaw
  state.pitch = clamp(state.pitch + input.lookPitch, -PITCH_LIMIT, PITCH_LIMIT)

  const speed = input.boost ? settings.sprintSpeed : settings.walkSpeed
  const sin = Math.sin(state.yaw)
  const cos = Math.cos(state.yaw)
  // Forward is -Z rotated by yaw, right is +X rotated by yaw.
  let tx = -sin * input.forward + cos * input.strafe
  let tz = -cos * input.forward - sin * input.strafe
  const planar = Math.hypot(tx, tz)
  if (planar > 1) {
    tx /= planar
    tz /= planar
  }

  const v = state.velocity
  const k = damp(settings.responsiveness * (state.grounded ? 1 : settings.airControl), dt)
  v.x += (tx * speed - v.x) * k
  v.z += (tz * speed - v.z) * k

  if (state.grounded) v.y = input.vertical > 0 ? settings.jumpSpeed : 0
  v.y = Math.max(v.y - settings.gravity * (v.y < 0 ? settings.fallGravity : 1) * dt, -TERMINAL_SPEED)

  return { x: v.x * dt, y: v.y * dt, z: v.z * dt }
}

/**
 * Applies the displacement the world allowed. Blocked motion cancels the matching
 * velocity, so the walker does not keep pushing into walls or ceilings.
 */
export const applyWalkMove = (state: WalkState, desired: Vec3, allowed: Vec3, grounded: boolean, dt: number): void => {
  const p = state.position
  p.x += allowed.x
  p.y += allowed.y
  p.z += allowed.z
  state.grounded = grounded
  const v = state.velocity
  if (dt > 0) {
    if (Math.abs(allowed.x) < Math.abs(desired.x)) v.x = allowed.x / dt
    if (Math.abs(allowed.z) < Math.abs(desired.z)) v.z = allowed.z / dt
  }
  // Landed, or head hit a ceiling.
  if (grounded && v.y < 0) v.y = 0
  if (desired.y > 0 && allowed.y < desired.y * 0.5) v.y = 0
}
