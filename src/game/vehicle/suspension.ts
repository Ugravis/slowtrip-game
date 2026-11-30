import { clamp } from '@/game/core/math'
import type { VehicleTuning } from './vehicleConfig'

/** Bump stops / limit straps: this many times stiffer than the spring, with extra damping. */
const STOP_STIFFNESS_RATIO = 8
const STOP_DAMPING = 6
/**
 * Digressive damping, like a real damper's blow-off valves: full rate up to the knee speed, then a
 * fraction of it. Sharp hits then kick the body far less than a linear damper would. Used by the
 * massless independent wheels; the solid axles' own mass already softens hits.
 */
const DAMPER_KNEE = 0.4
const DAMPER_HIGH_SPEED_RATIO = 0.3

/** Damper speed response: linear to the knee, then the shallower high-speed slope. */
const digressive = (rate: number): number => {
  const a = Math.abs(rate)
  return a <= DAMPER_KNEE ? rate : Math.sign(rate) * (DAMPER_KNEE + (a - DAMPER_KNEE) * DAMPER_HIGH_SPEED_RATIO)
}

/**
 * Coil-over force per unit of chassis mass (m/s²), positive pushes chassis and axle apart.
 * `rate` is dLength/dt: negative while compressing.
 */
export const springAccel = (length: number, rate: number, t: VehicleTuning, blowOff = false): number => {
  const damperRate = blowOff ? digressive(rate) : rate
  let a = t.stiffness * (t.restLength - length) - (rate < 0 ? t.compression : t.relaxation) * damperRate
  const min = t.restLength - t.maxTravel
  const max = t.restLength + t.maxTravel
  if (length < min) a += STOP_STIFFNESS_RATIO * t.stiffness * (min - length) - STOP_DAMPING * Math.min(rate, 0)
  else if (length > max) a -= STOP_STIFFNESS_RATIO * t.stiffness * (length - max) + STOP_DAMPING * Math.max(rate, 0)
  return a
}

/** Position within the travel: 0 full droop, 0.5 rest length, 1 full bump. */
export const travelRatio = (length: number, t: VehicleTuning): number =>
  clamp((t.restLength + t.maxTravel - length) / (2 * t.maxTravel), 0, 1)

/** Tire vertical load from its squash (spring-damper), in N. `normalSpeed` < 0 while closing in. */
export const tireLoad = (deflection: number, normalSpeed: number, stiffness: number, damping: number): number =>
  Math.max(0, stiffness * deflection - damping * normalSpeed)

export interface GripInput {
  /** Vertical load on the tire, in N. */
  load: number
  /** Contact point velocity along the wheel's rolling and lateral directions. */
  vLong: number
  vLat: number
  /** Gravity projected on the same directions: anticipated so a braked vehicle holds still on a slope. */
  gLong: number
  gLat: number
  /** Engine force on this wheel, in N (0 = free rolling or braking). */
  driveForce: number
  /** Brake impulse cap for this step. */
  brake: number
  /** Share of the vehicle mass carried by this wheel, used to cancel sliding in one step. */
  massShare: number
  frictionSlip: number
  sideFriction: number
  /** Rolling resistance coefficient (drag force / load); 0 or absent: none. */
  rolling?: number
  dt: number
}

export interface GripOutput {
  longImpulse: number
  latImpulse: number
  /** True when the friction circle clipped the requested grip. */
  sliding: boolean
}

/**
 * Longitudinal and lateral impulses that cancel contact sliding, clipped by a
 * friction circle (μ · load).
 */
export const solveGrip = (i: GripInput): GripOutput => {
  // Rolling resistance slows the rolling, never reverses it: capped by what stops the wheel.
  const roll = (i.rolling ?? 0) * i.load * i.dt
  let long =
    i.driveForce !== 0
      ? i.driveForce * i.dt - clamp(i.vLong * i.massShare, -roll, roll)
      : clamp(-(i.vLong + i.gLong * i.dt) * i.massShare, -i.brake - roll, i.brake + roll)
  let lat = -(i.vLat + i.gLat * i.dt) * i.massShare * i.sideFriction
  const max = i.load * i.frictionSlip * i.dt
  const mag = Math.hypot(long, lat)
  const sliding = mag > max
  if (sliding) {
    const k = mag > 0 ? max / mag : 0
    long *= k
    lat *= k
  }
  return { longImpulse: long, latImpulse: lat, sliding }
}
