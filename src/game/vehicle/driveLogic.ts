import { clamp, lerp } from '@/game/core/math'
import type { DrivetrainState } from './drivetrain'
import type { VehicleTuning } from './vehicleConfig'

export interface DriveInput {
  /** -1 full reverse / brake, 1 full throttle. */
  throttle: number
  /** -1 full left, 1 full right. */
  steer: number
  handbrake: boolean
  /** Driver's drivetrain settings; defaults to 2WD, open diffs, high range. */
  drivetrain?: DrivetrainState
  /** Driver's target tire pressure, in bar; defaults to road pressure. */
  tirePressure?: number
  /** Rear axles counter-steer, on vehicles that have it (locks above `REAR_STEER_LOCK_SPEED`). */
  rearSteer?: boolean
  /** Engine turning; false (no driver, dry tank) leaves the brakes and steering only. Defaults to true. */
  engineOn?: boolean
  /** No standstill hold off the brakes: a coupled trailer rolls wherever it is pulled. */
  freeRolling?: boolean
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
 * `traction` scales it for the gear, range and engine torque (`Gearbox.traction`, 1 = 1st gear at full torque).
 */
export const computeDrive = (
  input: DriveInput,
  forwardSpeed: number,
  currentSteer: number,
  tuning: VehicleTuning,
  dt: number,
  wheelCount = 4,
  traction = 1,
  wheelBase = 0,
  yawRate = 0,
): DriveCommand => {
  const steer = steerToward(input.steer, forwardSpeed, currentSteer, tuning, dt, wheelBase, yawRate)
  if (input.handbrake) return { engineForce: 0, brake: tuning.handbrake, steer }

  const t = Math.abs(input.throttle) < INPUT_DEADZONE ? 0 : input.throttle
  if (t === 0) return { engineForce: 0, brake: tuning.coastBrake, steer }

  const wantsForward = t > 0
  const movingAgainst = wantsForward ? forwardSpeed < -DIRECTION_SWITCH_SPEED : forwardSpeed > DIRECTION_SWITCH_SPEED
  if (movingAgainst) return { engineForce: 0, brake: tuning.brake * Math.abs(t), steer }

  // Dead engine: the accelerator does nothing, the vehicle coasts.
  if (input.engineOn === false) return { engineForce: 0, brake: tuning.coastBrake, steer }
  return { engineForce: tuning.engineForce * wheelCount * traction * t, brake: 0, steer }
}

/**
 * Speed-sensitive steering, rate-limited so the wheels never snap. With a roll stability limit
 * (`tuning.maxLateral`) and the `wheelBase`, full lock never asks more than that lateral acceleration;
 * and when the vehicle turns harder than that anyway (`yawRate`, rad/s: a heavy trailer pushing its
 * tail out), the lock is cut back in proportion.
 */
export const steerToward = (
  steerInput: number,
  forwardSpeed: number,
  current: number,
  tuning: VehicleTuning,
  dt: number,
  wheelBase = 0,
  yawRate = 0,
): number => {
  const speedFactor = clamp(Math.abs(forwardSpeed) / tuning.steerFadeSpeed, 0, 1)
  let limit = tuning.maxSteer * lerp(1, tuning.highSpeedSteer, speedFactor)
  const v2 = forwardSpeed * forwardSpeed
  // Turning at speed v on angle δ: lateral acceleration v² · tan δ / wheel base.
  if (tuning.maxLateral && wheelBase > 0 && v2 > 0) {
    limit = Math.min(limit, Math.atan((wheelBase * tuning.maxLateral) / v2))
    const lateral = Math.abs(yawRate * forwardSpeed)
    if (lateral > tuning.maxLateral) limit *= tuning.maxLateral / lateral
  }
  const target = clamp(steerInput, -1, 1) * limit
  const maxStep = tuning.steerRate * dt
  return current + clamp(target - current, -maxStep, maxStep)
}
