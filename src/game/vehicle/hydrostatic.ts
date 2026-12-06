import { clamp } from '@/game/core/math'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN, type DriveLimit, type DrivetrainState } from './drivetrain'
import { REVERSE, type GearboxSpec } from './gearbox'
import { turnDiffCap, type TrackDrive } from './trackDrive'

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

/**
 * Belt command ramps, in m/s²: the pumps swivel progressively (a heavy machine gathers speed over several
 * seconds), and the stick release slows to a stop.
 */
const COMMAND_ACCEL = 0.5
const COMMAND_DECEL = 2.5
/** Engine stopped: the pumps swing back to neutral on their springs, the motors braking the tracks gently (m/s²). */
const STALL_DECEL = 0.8
/** Below this command (m/s) the belts are held: the hydraulic circuit locks the motors. */
const HOLD_COMMAND = 0.02
/**
 * Each belt's speed change at full steer, as a share of the stick's full stroke, while moving: a turn
 * about 9 m wide in radius whatever the speed, about 20°/s at top speed.
 */
const TURN_SHARE = 0.12
/** Counter-rotation at full steer and no throttle (pivot turn, about 20°/s), as a share of the full stroke. */
const PIVOT_SHARE = 0.12
/** Belt speed difference ramps, in m/s²: steering in, and back out (letting go stops the turn at once). */
const TURN_IN = 1.5
const TURN_OUT = 6
/** Steering wheel shown in the cab: follows the stick at this rate, in strokes per second. */
const WHEEL_RATE = 4
/** Engine speed follows its target over this time constant, in seconds. */
const RPM_TAU = 0.25
/** Governor droop: full load pulls the engine this share below its rated speed (`peakRpm`). */
const DROOP = 0.08
/** The pumps' power limiting follows the belts' ground speed over this time constant, in seconds. */
const DISPLACEMENT_TAU = 0.3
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
export class HydrostaticDrive implements TrackDrive {
  /** Commanded belt speed per track (left, right), in m/s, ramped. */
  readonly belt: [number, number] = [0, 0]
  /** Force cap per track this step, in newtons. */
  readonly cap: [number, number] = [0, 0]
  /** Nothing on top of the belt servo: the pumps set the speed. */
  readonly push: readonly [number, number] = [0, 0]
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
  /** Ramped mean belt speed and half their difference, in m/s. */
  private mean = 0
  private diff = 0
  /** Steering stick as the cab's wheel shows it, -1..1, ramped. */
  steer = 0
  /** Steering as backing up (nose away from the steer) until the steer is let go: see `update`. */
  private steerBack = false
  private grip = 0
  /** Ground speed per track, smoothed (see `DISPLACEMENT_TAU`), in m/s. */
  private readonly actual: [number, number] = [0, 0]
  /** Push times ground speed per track, last step, in W (negative braking). */
  private readonly sidePowerUsed: [number, number] = [0, 0]
  private power = 0

  /** `engine`: the vehicle's engine speeds (the governor holds `maxRpm`); its ratios are unused. */
  constructor(
    readonly spec: HydrostaticSpec,
    engine: GearboxSpec,
    wheelCount: number,
    private readonly track = 2,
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
    // Stalled, the vehicle slows to a stop on its own (see `STALL_DECEL`), then the brakes hold it.
    this.braked = input.handbrake
    const idle = this.braked || !running
    const top = this.spec.maxSpeed / this.rangeRatio
    const steer = idle ? 0 : clamp(input.steer, -1, 1)
    this.steer += clamp(steer - this.steer, -WHEEL_RATE * dt, WHEEL_RATE * dt)
    const throttle = idle ? 0 : clamp(input.throttle, -1, 1)
    // Coasting backwards off the stick, the nose still swings away from the steer, like a car's, and
    // keeps doing so once stopped until the steer is let go: the pivot mix would turn it the other way.
    this.steerBack = throttle < 0 || (throttle === 0 && steer !== 0 && (this.steerBack || this.mean < -HOLD_COMMAND))
    mixTracks(throttle, throttle === 0 && this.steerBack ? -steer : steer, this.stroke)
    // The mean speed ramps like the vehicle's, the difference (the turn) on its own, quicker ramp.
    const mean = ((this.stroke[0] + this.stroke[1]) / 2) * top
    // Fast, the turn widens: the tracks would otherwise skid sideways (see `turnDiffCap`).
    const reach = turnDiffCap(this.mean, this.track)
    const diff = clamp(((this.stroke[0] - this.stroke[1]) / 2) * top, -reach, reach)
    const rate = Math.abs(mean) > Math.abs(this.mean) && mean * this.mean >= 0 ? COMMAND_ACCEL : running ? COMMAND_DECEL : STALL_DECEL
    this.mean += clamp(mean - this.mean, -rate * dt, rate * dt)
    const turn = Math.abs(diff) > Math.abs(this.diff) && diff * this.diff >= 0 ? TURN_IN : TURN_OUT
    this.diff += clamp(diff - this.diff, -turn * dt, turn * dt)
    this.belt[0] = this.mean + this.diff
    this.belt[1] = this.mean - this.diff
    for (let side = 0; side < 2; side++) {
      // Parked or stalled: the spring-applied brakes hold the belts as hard as the relief pressure would.
      const power = sidePower(this.spec.power, this.sidePowerUsed[1 - side]!)
      // Power limiting: the pumps' displacement drops as the pressure rises, so the cap follows the
      // belt's actual speed (a slow climb gets all the power as force), never below the command's own.
      const speed = Math.min(Math.abs(this.belt[side]!), Math.abs(this.actual[side]!))
      this.cap[side] = idle ? trackForceCap(this.spec, this.lowRange, 0) : trackForceCap(this.spec, this.lowRange, speed, power)
    }
    this.holding = this.braked || (Math.abs(this.belt[0]) < HOLD_COMMAND && Math.abs(this.belt[1]) < HOLD_COMMAND && Math.abs(this.stroke[0]) + Math.abs(this.stroke[1]) === 0)
    const stick = running && !this.braked ? Math.min(1, Math.max(Math.abs(input.throttle), Math.abs(input.steer))) : 0
    // The pumps take what the tracks need: the engine works as hard as they load it (fuel follows).
    this.gearbox.throttle = running && !this.braked ? this.load : 0
    this.gearbox.gear = this.belt[0] + this.belt[1] < -HOLD_COMMAND ? REVERSE : 0
    const e = this.gearbox.spec
    // The governor runs the engine up to its rated speed with the stick; the load pulls it down a little.
    const target = running ? e.idleRpm + (e.peakRpm - e.idleRpm) * stick * (1 - DROOP * this.load) : 0
    this.gearbox.rpm += (target - this.gearbox.rpm) * (1 - Math.exp(-dt / RPM_TAU))
  }

  /**
   * After the contacts pushed: `pushed` is the force each track put down (N, along its belt), `ground`
   * each track's mean ground speed (m/s), `slipping` whether the ground could not take a track's push.
   * Diagnoses the engine load and what limits the drive.
   */
  report(pushed: readonly [number, number], ground: readonly [number, number], slipping: boolean, dt: number): void {
    // The pumps' displacement control lags: smoothed, it does not chase every bump.
    const follow = 1 - Math.exp(-dt / DISPLACEMENT_TAU)
    for (let side = 0; side < 2; side++) this.actual[side]! += (ground[side]! - this.actual[side]!) * follow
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
    this.mean = this.diff = this.steer = 0
    this.steerBack = false
    this.actual[0] = this.actual[1] = 0
    this.sidePowerUsed[0] = this.sidePowerUsed[1] = 0
    this.load = 0
    this.grip = 0
    this.power = 0
    this.limit = null
  }
}
