import { clamp, lerp } from '@/game/core/math'
import type { VehicleTuning } from './vehicleConfig'

/** Engine and automatic gearbox of a vehicle (fixed hardware). */
export interface GearboxSpec {
  /**
   * Forward ratios, 1st first. Only their proportions matter: 1st gear puts down the
   * full engine force, top gear reaches `maxSpeed` at `maxRpm`.
   */
  ratios: number[]
  idleRpm: number
  /** End of the torque plateau: past it the governor fades the torque to 0 at `maxRpm`. */
  peakRpm: number
  maxRpm: number
  /** Transfer case with a low range; without one, the driver's low range has no effect. */
  lowRange: boolean
  /** Torque converter multiplication at stall (wheels held, full throttle). */
  converterRatio: number
}

export type GearTuning = Pick<VehicleTuning, 'maxSpeed' | 'reverseRatio' | 'reverseSpeed' | 'lowRangeRatio'>

/** Gear index of reverse; forward gears count from 0. */
export const REVERSE = -1

/** Shift points, as fractions of `maxRpm`: light throttle first, full throttle second. */
const UPSHIFT = [0.5, 0.85] as const
const DOWNSHIFT = [0.33, 0.55] as const
/** An upshift skips gears as long as the engine lands at or above this share of `maxRpm`. */
const LANDING = [0.42, 0.68] as const
/** Minimum time between two shifts, in seconds: no hunting over bumps. */
const SHIFT_INTERVAL = 0.7
/** The drive force dips to this share for `SHIFT_TIME` seconds after each shift. */
const SHIFT_TIME = 0.2
const SHIFT_TORQUE = 0.4
/** Below this forward speed (m/s) the gearbox is back in 1st. */
const STOP_SPEED = 0.5
/** Against the motion, the opposite direction is selected below this speed (see `computeDrive`). */
const DIRECTION_SWITCH_SPEED = 0.6
/** Torque converter stall: at full throttle the engine revs this far from idle toward `peakRpm`. */
const STALL = 0.45
/** Speed ratio (turbine over pump) where the converter stops multiplying torque. */
const COUPLING = 0.85
/** The lockup clutch engages past `COUPLING` and lets go below this speed ratio. */
const UNLOCK = 0.75
const SOLVE_STEPS = 14
/** Engine inertia: the rev counter follows its target over this time constant, in seconds. */
const RPM_TAU = 0.12

/** Full engine torque on the plateau, fading linearly to 0 at the governed speed. */
export const torqueFactor = (rpm: number, spec: GearboxSpec): number =>
  rpm <= spec.peakRpm ? 1 : clamp((spec.maxRpm - rpm) / (spec.maxRpm - spec.peakRpm), 0, 1)

/** Ground speed at `maxRpm` in `gear`, in m/s. */
export const gearTopSpeed = (gear: number, spec: GearboxSpec, tuning: GearTuning, low: boolean): number => {
  const range = low ? tuning.lowRangeRatio : 1
  if (gear === REVERSE) return tuning.reverseSpeed / range
  return (tuning.maxSpeed * spec.ratios[spec.ratios.length - 1]!) / spec.ratios[gear]! / range
}

/** Drive force of `gear` relative to 1st gear in high range, at full torque. */
export const gearForceRatio = (gear: number, spec: GearboxSpec, tuning: GearTuning, low: boolean): number =>
  (low ? tuning.lowRangeRatio : 1) * (gear === REVERSE ? tuning.reverseRatio : spec.ratios[gear]! / spec.ratios[0]!)

/** Engine speed the wheels impose in `gear` (no converter slip), in rpm. */
export const wheelRpm = (gear: number, speed: number, spec: GearboxSpec, tuning: GearTuning, low: boolean): number =>
  (spec.maxRpm * Math.abs(speed)) / gearTopSpeed(gear, spec, tuning, low)

/** Engine speed with the wheels held at full throttle: the converter absorbs all the engine torque. */
export const stallRpm = (spec: GearboxSpec): number => spec.idleRpm + STALL * (spec.peakRpm - spec.idleRpm)

/** Converter output torque over its input torque at a speed ratio (turbine over pump). */
export const converterTorqueRatio = (sr: number, spec: GearboxSpec): number =>
  sr >= COUPLING ? 1 : spec.converterRatio - ((spec.converterRatio - 1) * Math.max(0, sr)) / COUPLING

/**
 * Torque the converter pump absorbs, relative to the engine's peak torque: rises with the
 * square of the engine speed, constant capacity up to the coupling point, none once in sync.
 */
const pumpTorque = (rpm: number, turbineRpm: number, stall: number): number => {
  const sr = turbineRpm / rpm
  const capacity = sr < COUPLING ? 1 : Math.max(0, (1 - sr) / (1 - COUPLING))
  return (rpm / stall) ** 2 * capacity
}

/**
 * Engine speed where the engine torque at `throttle` balances what the converter absorbs, with
 * the turbine at `turbineRpm`. Held wheels give the stall speed; rolling, the engine runs above them.
 */
export const converterRpm = (throttle: number, turbineRpm: number, spec: GearboxSpec): number => {
  const stall = stallRpm(spec)
  const balance = (rpm: number) => throttle * torqueFactor(rpm, spec) - pumpTorque(rpm, turbineRpm, stall)
  let lo = Math.max(turbineRpm, spec.idleRpm)
  let hi = spec.maxRpm
  if (lo >= hi || balance(lo) <= 0) return Math.min(lo, hi)
  if (balance(hi) >= 0) return hi
  // Engine torque falls and pump torque rises with speed: a single crossing, bisected.
  for (let i = 0; i < SOLVE_STEPS; i++) {
    const mid = (lo + hi) / 2
    if (balance(mid) > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * Automatic shift decision in a forward gear: up past a throttle-dependent point (skipping
 * gears on close-ratio boxes while the revs stay high enough), down when the engine lugs,
 * unless the lower gear would rev past the upshift point.
 */
export const pickGear = (gear: number, speed: number, throttle: number, spec: GearboxSpec, tuning: GearTuning, low: boolean): number => {
  const t = clamp(Math.abs(throttle), 0, 1)
  const rpm = wheelRpm(gear, speed, spec, tuning, low)
  const up = lerp(UPSHIFT[0], UPSHIFT[1], t) * spec.maxRpm
  const last = spec.ratios.length - 1
  if (gear < last && rpm > up) {
    const landing = lerp(LANDING[0], LANDING[1], t) * spec.maxRpm
    let next = gear + 1
    while (next < last && wheelRpm(next + 1, speed, spec, tuning, low) >= landing) next++
    return next
  }
  const down = lerp(DOWNSHIFT[0], DOWNSHIFT[1], t) * spec.maxRpm
  if (gear > 0 && rpm < down && wheelRpm(gear - 1, speed, spec, tuning, low) < up) return gear - 1
  return gear
}

/** Automatic gearbox state: picks the gear each step and gives the drive force multiplier. */
export class Gearbox {
  /** Forward gear index from 0, or `REVERSE`. */
  gear = 0
  /** Engine speed, eased: what the rev counter shows. */
  rpm: number
  /**
   * Drive force per unit of throttle, relative to 1st gear in high range at peak torque:
   * gear, range, engine torque at its speed, converter multiplication, shift dip.
   */
  traction = 1
  /** Lockup clutch engaged: the engine turns with the wheels, the converter no longer slips. */
  locked = false
  /** Accelerator in the gear's direction, 0 to 1, as of the last update (0 while braking or stopped). */
  throttle = 0
  private sinceShift = SHIFT_INTERVAL

  constructor(readonly spec: GearboxSpec) {
    this.rpm = spec.idleRpm
  }

  /** `running` false: engine stopped (no driver, or out of fuel); it spins down and drives nothing. */
  update(throttle: number, forwardSpeed: number, low: boolean, tuning: GearTuning, dt: number, running = true): void {
    const { spec } = this
    this.sinceShift += dt
    // Same direction rule as the pedal logic: the opposite pedal brakes until nearly stopped.
    if (throttle < 0 && forwardSpeed < DIRECTION_SWITCH_SPEED) this.gear = REVERSE
    else if (throttle > 0 && forwardSpeed > -DIRECTION_SWITCH_SPEED && this.gear === REVERSE) this.gear = 0
    if (this.gear !== REVERSE) {
      // Stopped or rolling back: 1st, never a shift on the wheels turning the wrong way.
      if (forwardSpeed < STOP_SPEED) this.gear = 0
      else if (this.sinceShift >= SHIFT_INTERVAL) {
        const next = pickGear(this.gear, forwardSpeed, throttle, spec, tuning, low)
        if (next !== this.gear) {
          this.gear = next
          this.sinceShift = 0
        }
      }
    }
    // Wheels turning against the gear (rolling back on a climb) hold the turbine: full stall.
    const along = this.gear === REVERSE ? -forwardSpeed : forwardSpeed
    const turbine = wheelRpm(this.gear, Math.max(0, along), spec, tuning, low)
    // The pedal against the gear brakes (see `computeDrive`): the engine idles meanwhile.
    const t = running ? clamp(this.gear === REVERSE ? -throttle : throttle, 0, 1) : 0
    this.throttle = t
    if (!running) {
      this.locked = false
      this.traction = 0
      this.rpm += (0 - this.rpm) * (1 - Math.exp(-dt / RPM_TAU))
      return
    }
    const free = converterRpm(t, turbine, spec)
    const sr = turbine / free
    this.locked = this.gear !== REVERSE && turbine >= spec.idleRpm && sr >= (this.locked ? UNLOCK : COUPLING)
    const target = this.locked ? Math.min(turbine, spec.maxRpm) : free
    const tr = this.locked ? 1 : converterTorqueRatio(sr, spec)
    const dip = this.sinceShift < SHIFT_TIME ? SHIFT_TORQUE : 1
    // At balance the engine gives `t · torqueFactor(target)`: per unit of throttle, the curve itself.
    this.traction = gearForceRatio(this.gear, spec, tuning, low) * torqueFactor(target, spec) * tr * dip
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / RPM_TAU))
  }
}
