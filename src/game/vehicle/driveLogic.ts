import { clamp, lerp } from '@/game/core/math'
import type { DrivetrainState } from './drivetrain'
import type { VehicleTuning } from './vehicleConfig'

export interface DriveInput {
  /** -1 full reverse / brake, 1 full throttle. */
  throttle: number
  /** -1 full left, 1 full right. */
  steer: number
  handbrake: boolean
  /** Driver's drivetrain settings; defaults to 2WD, open diffs, auto gearbox. */
  drivetrain?: DrivetrainState
  /** Driver's target tire pressure, in bar; defaults to road pressure. */
  tirePressure?: number
  /** Rear axles counter-steer, on vehicles that have it (locks above `REAR_STEER_LOCK_SPEED`). */
  rearSteer?: boolean
}

/** Per-axle commands; the controller dispatches them to the wheels. */
export interface DriveCommand {
  /** Total force at the wheels, in newtons; negative drives backward. Split by `distributeDrive`. */
  engineForce: number
  /** Brake impulse cap per wheel. */
  brake: number
  /** Lead axle angle in radians, positive turns right; `Steering` derives every wheel's own. */
  steer: number
}

/** Below this speed (m/s), pressing the opposite direction switches gear instead of braking. */
const DIRECTION_SWITCH_SPEED = 0.6
const INPUT_DEADZONE = 0.05

/**
 * Arcade-style pedal logic: forward speeds up, back brakes then reverses.
 * The parking brake cuts the engine and locks every wheel.
 * `forwardSpeed` is the chassis velocity along its forward axis, in m/s.
 * `wheelCount` sizes the total force (`engineForce` is per wheel with all of them driven);
 * low range multiplies it by `lowRangeRatio` and divides the top speed by it.
 */
export const computeDrive = (
  input: DriveInput,
  forwardSpeed: number,
  currentSteer: number,
  tuning: VehicleTuning,
  dt: number,
  wheelCount = 4,
  lowRange = false,
): DriveCommand => {
  const steer = steerToward(input.steer, forwardSpeed, currentSteer, tuning, dt)
  if (input.handbrake) return { engineForce: 0, brake: tuning.handbrake, steer }

  const t = Math.abs(input.throttle) < INPUT_DEADZONE ? 0 : input.throttle
  if (t === 0) return { engineForce: 0, brake: tuning.coastBrake, steer }

  const wantsForward = t > 0
  const movingAgainst = wantsForward ? forwardSpeed < -DIRECTION_SWITCH_SPEED : forwardSpeed > DIRECTION_SWITCH_SPEED
  if (movingAgainst) return { engineForce: 0, brake: tuning.brake * Math.abs(t), steer }

  const ratio = wantsForward ? 1 : tuning.reverseRatio
  const range = lowRange ? tuning.lowRangeRatio : 1
  const maxSpeed = (tuning.maxSpeed * ratio) / range
  // Linear torque fade: full force at standstill, none at max speed.
  const fade = clamp(1 - Math.abs(forwardSpeed) / maxSpeed, 0, 1)
  return { engineForce: tuning.engineForce * wheelCount * range * ratio * t * fade, brake: 0, steer }
}

/** Speed-sensitive steering, rate-limited so the wheels never snap. */
export const steerToward = (
  steerInput: number,
  forwardSpeed: number,
  current: number,
  tuning: VehicleTuning,
  dt: number,
): number => {
  const speedFactor = clamp(Math.abs(forwardSpeed) / tuning.maxSpeed, 0, 1)
  const target = clamp(steerInput, -1, 1) * tuning.maxSteer * lerp(1, tuning.highSpeedSteer, speedFactor)
  const maxStep = tuning.steerRate * dt
  return current + clamp(target - current, -maxStep, maxStep)
}
