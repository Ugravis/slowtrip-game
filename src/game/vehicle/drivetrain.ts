import { rotateForward, type Quat } from './attitude'
import type { AxleLayout, VehicleTuning, WheelSpec } from './vehicleConfig'

/** Driver-selected drivetrain settings. */
export interface DrivetrainState {
  /** Drives every axle; off, only the axles flagged `driven` (the non-steered ones) are. */
  allWheelDrive: boolean
  /** Locks every cross-axle differential: both wheels of an axle get torque up to their own grip. */
  diffLock: boolean
  /** Lets the gearbox pick low range by itself; off, `lowRange` decides. */
  autoGearbox: boolean
  lowRange: boolean
}

export const DEFAULT_DRIVETRAIN: DrivetrainState = {
  allWheelDrive: false,
  diffLock: false,
  autoGearbox: true,
  lowRange: false,
}

/** Auto low range: engaged while crawling up a slope, released once rolling fast or on the flat. */
const AUTO_ENGAGE_SPEED = 3
const AUTO_RELEASE_SPEED = 6
/** Grade (rise over run) along the drive direction. */
const AUTO_ENGAGE_GRADE = 0.2
const AUTO_RELEASE_GRADE = 0.08
/** The auto gearbox judges the slope over this time constant: bumps rock the chassis, not the hill. */
const GRADE_TAU = 0.6
/** A range change must be wanted this long before it happens: no hunting over bumps. */
const SHIFT_DELAY = 0.8
/** Driveline inertia: wheel forces follow their target over this time constant, in seconds. */
const FORCE_TAU = 0.1
/** Off the throttle, the eased force bleeds away over this time constant (it is not applied meanwhile). */
const IDLE_TAU = 0.5

export const isAxleDriven = (axle: Pick<AxleLayout, 'driven'>, allWheelDrive: boolean): boolean =>
  allWheelDrive || axle.driven

/**
 * Next auto low-range state, with hysteresis. `grade` is the climb along the
 * chassis forward axis (positive nose up); `throttle` gives the drive direction.
 */
export const updateAutoRange = (wasLow: boolean, forwardSpeed: number, grade: number, throttle: number): boolean => {
  // Along the drive direction: rolling back down against the throttle is a stall, not speed.
  const speed = throttle < 0 ? -forwardSpeed : forwardSpeed
  const climb = throttle < 0 ? -grade : grade
  if (wasLow) return speed < AUTO_RELEASE_SPEED && climb > AUTO_RELEASE_GRADE
  return speed < AUTO_ENGAGE_SPEED && throttle !== 0 && climb > AUTO_ENGAGE_GRADE
}

/** Climb along the chassis forward axis (rise over run), positive nose up. */
export const forwardGrade = (q: Quat): number => {
  const f = rotateForward(q)
  return f.y / Math.max(Math.hypot(f.x, f.z), 1e-3)
}

export const effectiveLowRange = (state: DrivetrainState, autoLow: boolean): boolean =>
  state.autoGearbox ? autoLow : state.lowRange

/**
 * Splits the engine's total force over the wheels into `out` (newtons per wheel).
 * The transfer case and inter-axle diffs are locked: force an axle cannot put
 * down goes to the other driven axles. Each axle's own differential:
 * - open: both wheels get the same force, capped by the weaker wheel's grip
 *   (a wheel in the air leaves the axle with nothing);
 * - locked: each wheel takes up to its own grip, the surplus goes across.
 * Grip is `frictionSlip · load`. `loads` follows `wheels` (left then right per axle).
 */
export const distributeDrive = (
  total: number,
  wheels: readonly WheelSpec[],
  loads: readonly number[],
  axleCount: number,
  state: DrivetrainState,
  frictionSlip: number,
  out: number[],
): void => {
  for (let i = 0; i < wheels.length; i++) out[i] = 0
  if (total === 0) return
  const sign = Math.sign(total)
  let remaining = Math.abs(total)
  let open = 0
  for (let a = 0; a < axleCount; a++) if (isAxleDriven(wheels[a * 2]!, state.allWheelDrive)) open++
  // Rounds of equal shares: an axle that saturates drops out, the rest share what it left.
  let saturated = 0 // Bit per axle: no allocation in the physics step.
  for (let round = 0; round < axleCount && open > 0 && remaining > 1e-6; round++) {
    const share = remaining / open
    let used = 0
    for (let a = 0; a < axleCount; a++) {
      const l = a * 2
      const r = l + 1
      if (saturated & (1 << a) || !isAxleDriven(wheels[l]!, state.allWheelDrive)) continue
      const capL = Math.max(0, loads[l]! * frictionSlip - Math.abs(out[l]!))
      const capR = Math.max(0, loads[r]! * frictionSlip - Math.abs(out[r]!))
      let fl: number
      let fr: number
      if (state.diffLock) {
        fl = Math.min(share / 2, capL)
        fr = Math.min(share - fl, capR)
        fl = Math.min(share - fr, capL)
      } else {
        fl = fr = Math.min(share / 2, capL, capR)
      }
      out[l] = out[l]! + sign * fl
      out[r] = out[r]! + sign * fr
      used += fl + fr
      if (fl + fr < share - 1e-6) {
        saturated |= 1 << a
        open--
      }
    }
    remaining -= used
    if (used < 1e-6) break
  }
}

/** Per-vehicle drivetrain: resolves the gearbox range and splits the engine force each step. */
export class Drivetrain {
  /** Force per wheel for this step, in N, signed like the throttle. */
  readonly force: number[]
  /** Wheels the engine reaches with the current settings (render and HUD). */
  readonly driven: boolean[]
  lowRange = false
  /** Transfer case reduction in use: 1 in high range, `lowRangeRatio` in low. */
  rangeRatio = 1
  diffLock = false
  private autoLow = false
  /** Low-passed grade, and how long the other range has been wanted. */
  private grade = 0
  private shiftTimer = 0
  private readonly loads: number[]
  private readonly target: number[]
  /** Eased force per wheel: kept through braking steps, so the pedal logic flipping does not reset it. */
  private readonly eased: number[]

  constructor(
    private readonly wheels: readonly WheelSpec[],
    private readonly axleCount: number,
  ) {
    this.force = wheels.map(() => 0)
    this.driven = wheels.map((w) => w.driven)
    this.loads = wheels.map(() => 0)
    this.target = wheels.map(() => 0)
    this.eased = wheels.map(() => 0)
  }

  /** Settles the range and driven wheels from the driver's settings; call before `computeDrive`. */
  update(state: DrivetrainState, throttle: number, forwardSpeed: number, grade: number, dt: number): void {
    this.grade += (grade - this.grade) * (1 - Math.exp(-dt / GRADE_TAU))
    const wanted = updateAutoRange(this.autoLow, forwardSpeed, this.grade, throttle)
    this.shiftTimer = wanted === this.autoLow ? 0 : this.shiftTimer + dt
    if (this.shiftTimer >= SHIFT_DELAY) {
      this.autoLow = wanted
      this.shiftTimer = 0
    }
    this.lowRange = effectiveLowRange(state, this.autoLow)
    this.diffLock = state.diffLock
    for (let i = 0; i < this.wheels.length; i++) this.driven[i] = isAxleDriven(this.wheels[i]!, state.allWheelDrive)
  }

  /**
   * Splits `total` using the last step's tire loads (one step of lag, unnoticeable at 60 Hz).
   * Each wheel's force then eases toward its share (driveline inertia), so a tire whose load
   * bounces does not pulse the torque; lifting off the throttle drops it at once.
   */
  split(
    total: number,
    state: DrivetrainState,
    wheelLoads: readonly { load: number }[],
    tuning: Pick<VehicleTuning, 'frictionSlip' | 'lowRangeRatio'>,
    dt: number,
  ): void {
    this.rangeRatio = this.lowRange ? tuning.lowRangeRatio : 1
    for (let i = 0; i < wheelLoads.length; i++) this.loads[i] = wheelLoads[i]!.load
    distributeDrive(total, this.wheels, this.loads, this.axleCount, state, tuning.frictionSlip, this.target)
    const k = 1 - Math.exp(-dt / (total === 0 ? IDLE_TAU : FORCE_TAU))
    for (let i = 0; i < this.force.length; i++) {
      const e = this.eased[i]!
      const t = this.target[i]!
      // Reversing the push: no inertia to carry over.
      this.eased[i] = e * t < 0 ? t : e + (t - e) * k
      // Off the throttle (or braking): no drive at all, so the brakes apply.
      this.force[i] = total === 0 ? 0 : this.eased[i]!
    }
  }
}
