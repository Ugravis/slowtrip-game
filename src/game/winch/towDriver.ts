import { clamp, rotateByQuat, type Quat, type Vec3 } from '@/game/core/math'

/**
 * Strongest pedal the tow assist brakes with, out of 1: reached at `FULL_SLACK`. A light help for the
 * player towing, not a careful driver: the towed vehicle may still bump into the one ahead.
 */
export const TOW_BRAKE = 0.3
/** Slack, in meters, the driver lets go before braking, and at which it brakes its strongest. */
const NO_SLACK = 0.4
const FULL_SLACK = 1.5
/** Below this speed (m/s) the driver does not brake: the vehicle is not catching up. */
const ROLLING = 0.6

const inverse: Quat = { x: 0, y: 0, z: 0, w: 1 }
const local: Vec3 = { x: 0, y: 0, z: 0 }

/** The tightest cable on a vehicle: its slack, direction it pulls (world space) and fastening (chassis space). */
export interface TowPull {
  /** Cable out minus the path length, in meters: 0 or less when taut. */
  slack: number
  readonly direction: Vec3
  readonly mount: Vec3
}

/** What the driver of a towed vehicle does each step. */
export interface TowDriver {
  /** Steering command, -1 left to 1 right. */
  steer: number
  /** Pedal: 0, or against the motion to brake (see `computeDrive`). */
  throttle: number
}

export const createTowDriver = (): TowDriver => ({ steer: 0, throttle: 0 })

/**
 * One step of the driver nobody plays at the wheel of a vehicle on a cable, written into `driver`.
 * Steering: pulled by the front, the front wheels point along the cable, toward the vehicle ahead;
 * by the rear, the vehicle backs up and is steered so its rear follows the cable; from a side,
 * straight. Without it, a lightly loaded cable cannot turn the vehicle: its tires hold it straight.
 * Braking: once the cable hangs slack while it rolls (it is catching up), lightly, more with the slack.
 * `rotation`: chassis rotation; `maxSteer`: full lock, in radians; `forwardSpeed`: m/s, + forward.
 */
export const driveTowed = (driver: TowDriver, pull: TowPull, rotation: Quat, maxSteer: number, forwardSpeed: number): TowDriver => {
  const { mount } = pull
  if (Math.abs(mount.x) >= Math.abs(mount.z)) driver.steer = 0
  else {
    // Pull direction in chassis space (forward is -Z, right +X).
    inverse.x = -rotation.x
    inverse.y = -rotation.y
    inverse.z = -rotation.z
    inverse.w = rotation.w
    rotateByQuat(inverse, pull.direction, local)
    const angle = Math.atan2(local.x, mount.z < 0 ? -local.z : local.z)
    driver.steer = clamp(angle / maxSteer, -1, 1)
  }
  const brake = Math.abs(forwardSpeed) > ROLLING ? clamp((pull.slack - NO_SLACK) / (FULL_SLACK - NO_SLACK), 0, 1) : 0
  driver.throttle = brake > 0 ? -Math.sign(forwardSpeed) * brake * TOW_BRAKE : 0
  return driver
}
