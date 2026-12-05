import { clamp } from '@/game/core/math'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN, type DriveLimit, type DrivetrainState } from './drivetrain'
import { REVERSE, type GearboxSpec } from './gearbox'

/**
 * Dual-path hydrostatic drive of a tracked vehicle: the diesel turns two variable pumps, each feeding
 * the motor of one track. The driver sets track speeds, not torque: each belt runs at its commanded
 * speed as long as the relief pressure (a force cap) and the engine power allow. The only mechanical
 * choice is the final drive's low range: more force, less speed.
 */
export interface HydrostaticSpec {
  /** Power reaching the sprockets, after the pumps' and motors' losses, in watts. */
  power: number
  /** Tractive force of both tracks together at relief pressure, high range, in newtons. */
  maxForce: number
  /** Belt speed at full stroke, high range, in m/s. */
  maxSpeed: number
  /** Low range reduction: force × ratio, speed ÷ ratio. */
  lowRangeRatio: number
}

/** Belt command ramps, in m/s²: the pumps swivel progressively, and the stick release slows to a stop. */
const COMMAND_ACCEL = 1.2
const COMMAND_DECEL = 2.5
/** Below this command (m/s) the belts are held: the hydraulic circuit locks the motors. */
const HOLD_COMMAND = 0.02
/** Speed difference between the belts, at full steer, as a share of the stick's full stroke while moving. */
const TURN_SHARE = 0.6
/** Counter-rotation at full steer and no throttle (pivot turn), as a share of the full stroke. */
const PIVOT_SHARE = 0.35
/** Engine speed follows its target over this time constant, in seconds. */
const RPM_TAU = 0.25
/** Governor droop: full load pulls the engine this share below its governed speed. */
const DROOP = 0.08
/** Power and limit diagnosis smoothing, in seconds. */
const LOAD_TAU = 0.3
/** Power-limited: the tracks push at their cap and the vehicle advances slower than this (m/s). */
const STUCK_SPEED = 0.3

/**
 * Car-like mix of the driver's stick into belt strokes (-1..1), left then right, into `out`. Throttle
 * sets the mean; steer slows the inner track while moving, the way a wheel would turn the vehicle
 * (backing up, the nose swings away from the steer like a car's), and counter-rotates the tracks at a
 * standstill (pivot turn, nose toward the steer).
 */
export const mixTracks = (throttle: number, steer: number, out: [number, number]): [number, number] => {
  const t = clamp(throttle, -1, 1)
  const s = clamp(steer, -1, 1)
  const diff = s * (TURN_SHARE * t + PIVOT_SHARE * (1 - Math.abs(t)))
  let left = t + diff
  let right = t - diff
  const peak = Math.max(1, Math.abs(left), Math.abs(right))
  left /= peak
  right /= peak
  out[0] = left
  out[1] = right
  return out
}

/**
 * Tractive force cap of one track at belt speed `speed` (m/s): relief pressure, then the engine power
 * it gets, `power` (W; half the engine's by default).
 */
export const trackForceCap = (spec: HydrostaticSpec, low: boolean, speed: number, power = spec.power / 2): number => {
  const range = low ? spec.lowRangeRatio : 1
  const relief = (spec.maxForce * range) / 2
  return Math.min(relief, power / Math.max(Math.abs(speed), 1e-3))
}

/**
 * Engine power one track can draw, in W, from what the other one did last step (`otherPower`: its
 * push times its speed, negative when it holds back): half the engine's, plus what the other leaves
 * unused, plus what it pumps back while braking (an inner track in a turn drives the outer one).
 */
export const sidePower = (total: number, otherPower: number): number =>
  total / 2 + Math.max(0, total / 2 - Math.max(0, otherPower)) + Math.max(0, -otherPower)

/** Engine view the HUD, fuel and sound read (the same fields as a stepped gearbox's). */
interface HydrostaticEngine {
  readonly spec: GearboxSpec
  rpm: number
  /** Stick deflection, 0..1: the fuel model's pedal. */
  throttle: number
  /** 0 forward, `REVERSE` backing up: the HUD's gear readout. */
  gear: number
}

/**
 * Per-step state of the hydrostatic drive: belt commands (ramped), force caps, engine speed and load.
 * The tracks' contacts read `belt` and `cap` (see `TrackedVehicle`) and report what they pushed.
 */
export class HydrostaticDrive {
  /** Commanded belt speed per track (left, right), in m/s, ramped. */
  readonly belt: [number, number] = [0, 0]
  /** Force cap per track this step, in newtons. */
  readonly cap: [number, number] = [0, 0]
  /** Belts held still (no command, parking brake or engine stopped). */
  holding = true
  /** Parking brake applied, or the engine stopped (spring-applied brakes). */
  braked = false
  lowRange = false
  rangeRatio = 1
  /** Tracks behave like locked differentials: each side pushes up to its own grip. */
  readonly diffLock = true
  readonly driven: boolean[]
  /** Push per road wheel last step, in newtons (the contacts write it). */
  readonly force: number[]
  load = 0
  limit: DriveLimit = null
  readonly gearbox: HydrostaticEngine
  private readonly effective: DrivetrainState = { allWheelDrive: true, diffLock: true, lowRange: false }
  private readonly stroke: [number, number] = [0, 0]
  private grip = 0
  /** Push times ground speed per track, last step, in W (negative braking). */
  private readonly sidePowerUsed: [number, number] = [0, 0]
  private power = 0

  /** `engine`: the vehicle's engine speeds (the governor holds `maxRpm`); its ratios are unused. */
  constructor(
    readonly spec: HydrostaticSpec,
    engine: GearboxSpec,
    wheelCount: number,
  ) {
    this.driven = Array.from({ length: wheelCount }, () => true)
    this.force = Array.from({ length: wheelCount }, () => 0)
    this.gearbox = { spec: engine, rpm: engine.idleRpm, throttle: 0, gear: 0 }
  }

  get effectiveState(): Readonly<DrivetrainState> {
    return this.effective
  }

  /** Belt commands and force caps for this step, from the driver's stick. `running`: the engine turns. */
  update(input: DriveInput, dt: number): void {
    const state = input.drivetrain ?? DEFAULT_DRIVETRAIN
    const running = input.engineOn !== false
    this.lowRange = state.lowRange
    this.rangeRatio = this.lowRange ? this.spec.lowRangeRatio : 1
    this.effective.lowRange = this.lowRange
    this.braked = input.handbrake || !running
    const top = this.spec.maxSpeed / this.rangeRatio
    mixTracks(this.braked ? 0 : input.throttle, this.braked ? 0 : input.steer, this.stroke)
    for (let side = 0; side < 2; side++) {
      const want = this.stroke[side]! * top
      const now = this.belt[side]!
      // Speeding up the belt, or slowing it down (toward zero or across it).
      const rate = Math.abs(want) > Math.abs(now) && want * now >= 0 ? COMMAND_ACCEL : COMMAND_DECEL
      this.belt[side] = now + clamp(want - now, -rate * dt, rate * dt)
      // Parked or stalled: the spring-applied brakes hold the belts as hard as the relief pressure would.
      const power = sidePower(this.spec.power, this.sidePowerUsed[1 - side]!)
      this.cap[side] = this.braked ? trackForceCap(this.spec, this.lowRange, 0) : trackForceCap(this.spec, this.lowRange, this.belt[side]!, power)
    }
    this.holding = this.braked || (Math.abs(this.belt[0]) < HOLD_COMMAND && Math.abs(this.belt[1]) < HOLD_COMMAND && Math.abs(this.stroke[0]) + Math.abs(this.stroke[1]) === 0)
    const stick = running ? Math.min(1, Math.max(Math.abs(input.throttle), Math.abs(input.steer))) : 0
    this.gearbox.throttle = this.braked ? 0 : stick
    this.gearbox.gear = this.belt[0] + this.belt[1] < -HOLD_COMMAND ? REVERSE : 0
    const e = this.gearbox.spec
    // The governor runs the engine up with the stick; the load pulls it down a little.
    const target = running ? e.idleRpm + (e.maxRpm - e.idleRpm) * this.gearbox.throttle * (1 - DROOP * this.load) : 0
    this.gearbox.rpm += (target - this.gearbox.rpm) * (1 - Math.exp(-dt / RPM_TAU))
  }

  /**
   * After the contacts pushed: `pushed` is the force each track put down (N, along its belt), `ground`
   * each track's mean ground speed (m/s), `slipping` whether the ground could not take a track's push.
   * Diagnoses the engine load and what limits the drive.
   */
  report(pushed: readonly [number, number], ground: readonly [number, number], slipping: boolean, dt: number): void {
    let power = 0
    let atCap = false
    for (let side = 0; side < 2; side++) {
      this.sidePowerUsed[side] = this.holding ? 0 : pushed[side]! * ground[side]!
      power += Math.max(0, this.sidePowerUsed[side]!)
      if (Math.abs(pushed[side]!) >= 0.95 * this.cap[side]!) atCap = true
    }
    const k = 1 - Math.exp(-dt / LOAD_TAU)
    const load = this.holding ? 0 : atCap ? 1 : clamp(power / this.spec.power, 0, 1)
    this.load += (load - this.load) * k
    this.grip += ((!this.holding && slipping ? 1 : 0) - this.grip) * k
    const stuck = !this.holding && atCap && Math.abs(ground[0] + ground[1]) < 2 * STUCK_SPEED
    this.power += ((stuck ? 1 : 0) - this.power) * k
    this.limit = this.grip > 0.5 ? 'grip' : this.power > 0.5 ? 'power' : null
  }

  reset(): void {
    this.belt[0] = this.belt[1] = 0
    this.sidePowerUsed[0] = this.sidePowerUsed[1] = 0
    this.load = 0
    this.grip = 0
    this.power = 0
    this.limit = null
  }
}
