import { clamp } from '@/game/core/math'
import { Gearbox, type GearboxSpec, type GearTuning } from './gearbox'
import type { AxleLayout, VehicleTuning, WheelSpec } from './vehicleConfig'

/** Driver-selected drivetrain settings. */
export interface DrivetrainState {
  /** Drives every axle; off, only the axles flagged `driven` (the non-steered ones) are. */
  allWheelDrive: boolean
  /** Locks every cross-axle differential: both wheels of an axle get torque up to their own grip. */
  diffLock: boolean
  /** Transfer case low range (vehicles that have one, see `GearboxSpec.lowRange`). */
  lowRange: boolean
}

/** Driveline hardware: without it, the matching driver setting has no effect (see `GearboxSpec.lowRange`). */
export interface DrivelineSpec {
  /** Transfer case able to drive every axle. */
  allWheelDrive: boolean
  /** Lockable cross-axle differentials. */
  diffLock: boolean
  /** All-wheel drive engaged when the vehicle leaves the factory (the driver may still take it out). */
  allWheelDriveAtStart?: boolean
}

/** Off-road driveline: all-wheel drive and lockers. */
export const FULL_DRIVELINE: DrivelineSpec = { allWheelDrive: true, diffLock: true }

export const DEFAULT_DRIVETRAIN: DrivetrainState = {
  allWheelDrive: false,
  diffLock: false,
  lowRange: false,
}

/** Driveline inertia: wheel forces follow their target over this time constant, in seconds. */
const FORCE_TAU = 0.1
/** Off the throttle, the eased force bleeds away over this time constant (it is not applied meanwhile). */
const IDLE_TAU = 0.5
/**
 * Launch: below this forward speed (m/s) the drive force builds progressively, whatever the gear and
 * range, so a full pedal from a standstill eases the vehicle off instead of jolting it (low range
 * included: the limit is on the vehicle's acceleration, not on the pedal). It fades out toward this speed.
 */
const LAUNCH_SPEED = 3
/**
 * At a standstill the drive force rises by at most this much vehicle acceleration per second (m/s³),
 * and by the second while an obstacle slows the vehicle down (nothing to jolt, and a slow build would
 * let a rock stop it dead). Blended over decelerations up to `LAUNCH_ACCEL` (m/s²).
 */
const LAUNCH_JERK = 5
const BLOCKED_JERK = 30
const LAUNCH_ACCEL = 1
const G = 9.81
/** Engine load and the limit diagnosis are smoothed over these time constants, in seconds. */
const ACCEL_TAU = 0.25
const LOAD_TAU = 0.3
const LIMIT_TAU = 0.3
/** Grip-limited once the tires can take less than this share of the engine's push. */
const GRIP_SHARE = 0.9
/** Power-limited: advancing slower than this (m/s, rolling back included) with the engine loaded past `POWER_LOAD`. */
const STUCK_SPEED = 0.3
const POWER_LOAD = 0.85

/**
 * Why the vehicle cannot go faster: the tires cannot put the engine's push down (`grip`),
 * or the engine gives all it can against the resistance and the vehicle stays put (`power`).
 */
export type DriveLimit = 'grip' | 'power' | null

export const isAxleDriven = (axle: Pick<AxleLayout, 'driven'>, allWheelDrive: boolean): boolean =>
  allWheelDrive || axle.driven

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

/** Per-vehicle drivetrain: runs the gearbox and splits the engine force each step. */
export class Drivetrain {
  /** Force per wheel for this step, in N, signed like the throttle. */
  readonly force: number[]
  /** Wheels the engine reaches with the current settings (render and HUD). */
  readonly driven: boolean[]
  lowRange = false
  /** Transfer case reduction in use: 1 in high range, `lowRangeRatio` in low. */
  rangeRatio = 1
  diffLock = false
  readonly gearbox: Gearbox
  /**
   * Engine load, 0 to 1: the share of the engine's full-throttle push spent against resistance
   * (slope, obstacle, drag) rather than on accelerating the vehicle.
   */
  load = 0
  limit: DriveLimit = null
  private speed = Number.NaN
  /** Low-passed acceleration along the chassis forward axis, in m/s². */
  private accel = 0
  /** Most drive force the launch allows this step, in N (see `LAUNCH_SPEED`). */
  private launch = 0
  private launchSign = 0
  private gripLimited = 0
  private powerLimited = 0
  private readonly loads: number[]
  private readonly target: number[]
  /** Eased force per wheel: kept through braking steps, so the pedal logic flipping does not reset it. */
  private readonly eased: number[]
  /** Driver settings the hardware honors, as of the last `update`. */
  private readonly effective: DrivetrainState = { ...DEFAULT_DRIVETRAIN }

  /** Driver settings the hardware honors, as of the last `update`. */
  get effectiveState(): Readonly<DrivetrainState> {
    return this.effective
  }

  constructor(
    private readonly wheels: readonly WheelSpec[],
    private readonly axleCount: number,
    gearbox: GearboxSpec,
    /** Total vehicle mass, in kg, load included (see `setMass`). */
    private mass: number,
    private readonly driveline: DrivelineSpec = FULL_DRIVELINE,
  ) {
    this.gearbox = new Gearbox(gearbox)
    this.force = wheels.map(() => 0)
    this.driven = wheels.map((w) => w.driven)
    this.loads = wheels.map(() => 0)
    this.target = wheels.map(() => 0)
    this.eased = wheels.map(() => 0)
  }

  /** The vehicle took on or dropped a load: total mass, in kg. */
  setMass(mass: number): void {
    this.mass = mass
  }

  /** Settles the range, gear and driven wheels; call before `computeDrive`, with `gearbox.traction`. */
  update(state: DrivetrainState, throttle: number, forwardSpeed: number, tuning: GearTuning, dt: number, running = true): void {
    this.lowRange = state.lowRange && this.gearbox.spec.lowRange
    this.effective.allWheelDrive = state.allWheelDrive && this.driveline.allWheelDrive
    this.effective.diffLock = state.diffLock && this.driveline.diffLock
    this.effective.lowRange = this.lowRange
    this.gearbox.update(throttle, forwardSpeed, this.lowRange, tuning, dt, running)
    if (!Number.isNaN(this.speed)) {
      const a = (forwardSpeed - this.speed) / dt
      this.accel += (a - this.accel) * (1 - Math.exp(-dt / ACCEL_TAU))
    }
    this.speed = forwardSpeed
    this.diffLock = this.effective.diffLock
    for (let i = 0; i < this.wheels.length; i++) this.driven[i] = isAxleDriven(this.wheels[i]!, this.effective.allWheelDrive)
  }

  /**
   * Splits `total` using the last step's tire loads (one step of lag, unnoticeable at 60 Hz).
   * Each wheel's force then eases toward its share (driveline inertia), so a tire whose load
   * bounces does not pulse the torque; lifting off the throttle drops it at once.
   * Uses the settings of the last `update`, as far as the hardware honors them.
   * `grade`: sine of the chassis pitch, positive nose up (the launch holds the vehicle on a slope at once).
   */
  split(
    total: number,
    wheelLoads: readonly { load: number }[],
    tuning: Pick<VehicleTuning, 'frictionSlip' | 'lowRangeRatio' | 'engineForce'>,
    dt: number,
    grade = 0,
  ): void {
    total = this.limitLaunch(total, grade, dt)
    this.rangeRatio = this.lowRange ? tuning.lowRangeRatio : 1
    for (let i = 0; i < wheelLoads.length; i++) this.loads[i] = wheelLoads[i]!.load
    distributeDrive(total, this.wheels, this.loads, this.axleCount, this.effective, tuning.frictionSlip, this.target)
    const k = 1 - Math.exp(-dt / (total === 0 ? IDLE_TAU : FORCE_TAU))
    for (let i = 0; i < this.force.length; i++) {
      const e = this.eased[i]!
      const t = this.target[i]!
      // Reversing the push: no inertia to carry over.
      this.eased[i] = e * t < 0 ? t : e + (t - e) * k
      // Off the throttle (or braking): no drive at all, so the brakes apply.
      this.force[i] = total === 0 ? 0 : this.eased[i]!
    }
    this.diagnose(total, tuning.engineForce, dt)
  }

  /**
   * Caps the drive force near a standstill: it builds at `LAUNCH_JERK` (faster as the speed rises, or
   * while an obstacle slows the vehicle), from the force that holds the vehicle on the slope. Lifting
   * off lets the cap bleed slowly, so short pedal taps resume where the last one left off. Before any
   * `update` (speed unknown), no cap.
   */
  private limitLaunch(total: number, grade: number, dt: number): number {
    const sign = Math.sign(total)
    if (sign === 0) {
      this.launch *= Math.exp(-dt / IDLE_TAU)
      return 0
    }
    if (sign !== this.launchSign) this.launch = 0
    this.launchSign = sign
    const want = Math.abs(total)
    const s = Math.abs(this.speed) / LAUNCH_SPEED
    if (!(s < 1)) {
      this.launch = want
      return total
    }
    const hold = this.mass * G * Math.max(0, sign * grade)
    const jerk = BLOCKED_JERK + (LAUNCH_JERK - BLOCKED_JERK) * clamp(1 + (sign * this.accel) / LAUNCH_ACCEL, 0, 1)
    this.launch = Math.min(want, Math.max(hold, this.launch + (jerk * this.mass * dt) / (1 - s)))
    return sign * this.launch
  }

  /** Engine load and drive limit, from the push placed on the tires and how the vehicle answers. */
  private diagnose(total: number, engineForce: number, dt: number): void {
    let applied = 0
    let placed = 0
    for (let i = 0; i < this.force.length; i++) {
      applied += Math.abs(this.force[i]!)
      placed += Math.abs(this.target[i]!)
    }
    // Whatever the push does not turn into acceleration goes against resistance.
    const resist = applied - this.mass * this.accel * Math.sign(total)
    const capacity = engineForce * this.wheels.length * this.gearbox.traction
    const load = total === 0 || capacity <= 0 ? 0 : clamp(resist / capacity, 0, 1)
    this.load += (load - this.load) * (1 - Math.exp(-dt / LOAD_TAU))
    const grip = total !== 0 && placed < GRIP_SHARE * Math.abs(total)
    const power = total !== 0 && !grip && Math.sign(total) * this.speed < STUCK_SPEED && this.load > POWER_LOAD
    const k = 1 - Math.exp(-dt / LIMIT_TAU)
    this.gripLimited += ((grip ? 1 : 0) - this.gripLimited) * k
    this.powerLimited += ((power ? 1 : 0) - this.powerLimited) * k
    this.limit = this.gripLimited > 0.5 ? 'grip' : this.powerLimited > 0.5 ? 'power' : null
  }
}
