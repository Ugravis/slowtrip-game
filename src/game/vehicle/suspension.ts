import { clamp } from '@/game/core/math'
import type { VehicleSpec, VehicleTuning } from './vehicleConfig'

/** Bump stops / limit straps: this many times stiffer than the spring, with extra damping. */
const STOP_STIFFNESS_RATIO = 8
const STOP_DAMPING = 6
/**
 * Hydraulic bump stops: full force while compressing, only this share of it on the way back, so a
 * hard hit is spent instead of thrown back at the body. Blended in over `STOP_REBOUND_SPEED` (m/s)
 * of extension so a body resting on the stops does not chatter.
 */
const STOP_REBOUND = 0.25
const STOP_REBOUND_SPEED = 0.1
/**
 * Digressive damping, like a real damper's blow-off valves: full rate up to the knee speed, then a
 * fraction of it. Sharp hits then kick the body far less than a linear damper would, and a light
 * solid axle is not yanked off the ground after a rock.
 */
const DAMPER_KNEE = 0.4
const DAMPER_HIGH_SPEED_RATIO = 0.3

/** Damper speed response: linear to the knee, then the shallower high-speed slope. */
const digressive = (rate: number): number => {
  const a = Math.abs(rate)
  return a <= DAMPER_KNEE ? rate : Math.sign(rate) * (DAMPER_KNEE + (a - DAMPER_KNEE) * DAMPER_HIGH_SPEED_RATIO)
}

/** Bump stop force share at this stroke speed: 1 while compressing, `STOP_REBOUND` once extending. */
const stopShare = (extension: number): number =>
  extension <= 0 ? 1 : 1 - (1 - STOP_REBOUND) * Math.min(1, extension / STOP_REBOUND_SPEED)

/**
 * Coil-over force per unit of chassis mass (m/s²), positive pushes chassis and axle apart.
 * `rate` is dLength/dt: negative while compressing. `extension` is the stroke speed the bump stop
 * reacts to (defaults to `rate`; the solid axle passes it while asking for the elastic part alone).
 */
export const springAccel = (length: number, rate: number, t: VehicleTuning, blowOff = false, extension = rate): number => {
  const damperRate = blowOff ? digressive(rate) : rate
  let a = t.stiffness * (t.restLength - length) - (rate < 0 ? t.compression : t.relaxation) * damperRate
  const min = t.restLength - t.maxTravel
  const max = t.restLength + t.maxTravel
  if (length < min) a += STOP_STIFFNESS_RATIO * t.stiffness * (min - length) * stopShare(extension) - STOP_DAMPING * Math.min(rate, 0)
  else if (length > max) a -= STOP_STIFFNESS_RATIO * t.stiffness * (length - max) + STOP_DAMPING * Math.max(rate, 0)
  return a
}

/** No axle gets springs softer than this share of the average: keeps odd layouts sprung. */
const MIN_SPRING_SCALE = 0.25

/**
 * Spring (and damper) rate of each axle relative to the tuning's, from front to back. Rated for the
 * static load like a manufacturer would: every spring sags the same, so the body sits level however
 * the sprung mass is spread. Rates follow a linear law along the chassis, the one set that balances
 * both the weight and its moment about the center of mass for any axle count (the lever rule with
 * two axles). Their average stays 1: the tuning's static sag holds for every wheel.
 */
export const axleSpringScales = (spec: Pick<VehicleSpec, 'axles' | 'centerOfMass'>): number[] => {
  const rel = spec.axles.map((a) => a.z - spec.centerOfMass.z)
  const s1 = rel.reduce((s, r) => s + r, 0)
  const s2 = rel.reduce((s, r) => s + r * r, 0)
  const raw = rel.map((r) => (s2 > 0 ? 1 - (r * s1) / s2 : 1))
  const mean = raw.reduce((s, k) => s + k, 0) / raw.length
  return raw.map((k) => Math.max(MIN_SPRING_SCALE, k / mean))
}

/** Spring rates as built: the spec's own when it has them, otherwise rated from the weight spread. */
export const factorySpringScales = (spec: Pick<VehicleSpec, 'axles' | 'centerOfMass' | 'springScales'>): number[] =>
  spec.springScales ? [...spec.springScales] : axleSpringScales(spec)

/** Position within the travel: 0 full droop, 0.5 rest length, 1 full bump. */
export const travelRatio = (length: number, t: VehicleTuning): number =>
  clamp((t.restLength + t.maxTravel - length) / (2 * t.maxTravel), 0, 1)

/**
 * Rubber squashed against a rock edge spends most of the energy instead of giving it back: while the
 * body moves off the edge, the push gives only this share of its force. Otherwise the whole vehicle's push
 * stored in the squash throws it back off every edge it cannot climb. Blended in between these opening
 * speeds (m/s): below the first, solver jitter on a tire pressed against a face would ratchet it in.
 */
const TIRE_REBOUND = 0.2
const TIRE_REBOUND_FROM = 0.05
const TIRE_REBOUND_TO = 0.25

/** Tire vertical load from its squash (spring-damper), in N. `normalSpeed` < 0 while closing in. */
export const tireLoad = (deflection: number, normalSpeed: number, stiffness: number, damping: number): number =>
  Math.max(0, stiffness * deflection - damping * normalSpeed)

/**
 * Share of a rock edge's push across the suspension axis (the part that shoves the vehicle back) left
 * while the body moves off the edge at `normalSpeed` (m/s along the contact normal, > 0 opening).
 */
export const edgeRebound = (normalSpeed: number): number =>
  1 - (1 - TIRE_REBOUND) * clamp((normalSpeed - TIRE_REBOUND_FROM) / (TIRE_REBOUND_TO - TIRE_REBOUND_FROM), 0, 1)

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
