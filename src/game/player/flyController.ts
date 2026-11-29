import { clamp, damp, type Vec3 } from '@/game/core/math'
import type { InputFrame } from '@/game/input'

export interface FlyState {
  position: Vec3
  velocity: Vec3
  /** Rotation around Y in radians; 0 looks toward -Z. */
  yaw: number
  /** Rotation around X in radians; positive looks up. */
  pitch: number
}

export interface FlySettings {
  /** Cruise speed in m/s. */
  speed: number
  boostMultiplier: number
  /** Higher = snappier start/stop. */
  responsiveness: number
}

export const DEFAULT_FLY_SETTINGS: FlySettings = {
  speed: 12,
  boostMultiplier: 5,
  responsiveness: 10,
}

const PITCH_LIMIT = Math.PI / 2 - 0.01

export const createFlyState = (position: Vec3, yaw = 0, pitch = 0): FlyState => ({
  position: { ...position },
  velocity: { x: 0, y: 0, z: 0 },
  yaw,
  pitch,
})

/**
 * Creative-mode style flight: horizontal movement follows the yaw only,
 * vertical movement is a separate axis.
 */
export const updateFly = (state: FlyState, input: InputFrame, settings: FlySettings, dt: number): void => {
  state.yaw += input.lookYaw
  state.pitch = clamp(state.pitch + input.lookPitch, -PITCH_LIMIT, PITCH_LIMIT)

  const speed = settings.speed * (input.boost ? settings.boostMultiplier : 1)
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

  const k = damp(settings.responsiveness, dt)
  const v = state.velocity
  v.x += (tx * speed - v.x) * k
  v.y += (input.vertical * speed - v.y) * k
  v.z += (tz * speed - v.z) * k

  state.position.x += v.x * dt
  state.position.y += v.y * dt
  state.position.z += v.z * dt
}
