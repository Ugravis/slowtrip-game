import { clamp } from '@/game/core/math'
import type { DriveInput } from './driveLogic'
import { type DriveLimit, type DrivetrainState } from './drivetrain'
import { Gearbox, REVERSE, type GearboxSpec, type GearTuning } from './gearbox'
import type { PowertrainView } from './types'

/**
 * Most sideways acceleration a turn asks of the tracks, in m/s² (about 0.3 g): faster, the steer turns
 * wider instead of skidding the belts across the ground.
 */
const MAX_TURN_ACCEL = 3

/** Largest belt speed difference (m/s, half of it per side) for mean belt speed `speed` on gauge `track`. */
export const turnDiffCap = (speed: number, track: number): number => (MAX_TURN_ACCEL * track) / (2 * Math.max(Math.abs(speed), 1e-3))

/**
 * What a tracked vehicle's contacts need from its drive, hydrostatic or mechanical: per track (left,
 * right) a belt speed the patches servo to within a force cap, plus a push the engine adds on top.
 */
export interface TrackDrive extends PowertrainView {
  /** Belt speed per track, in m/s. */
  readonly belt: readonly [number, number]
  /** Most force per track this step, in newtons. */
  readonly cap: readonly [number, number]
  /** Engine force per track pushed on top of the belt servo, in newtons (0 hydrostatic). */
  readonly push: readonly [number, number]
  /** Belts held still (no command, brakes). */
  readonly holding: boolean
  readonly braked: boolean
  /** Steering stick as the cab's wheel shows it, -1..1. */
  readonly steer: number
  readonly force: number[]
  /** `mass`: the vehicle's, in kg (a mechanical drive's rotating parts add to its inertia). */
  update(input: DriveInput, dt: number, forwardSpeed: number, tuning: GearTuning, mass: number): void
  report(pushed: readonly [number, number], ground: readonly [number, number], slipping: boolean, dt: number): void
  reset(): void
}

/**
 * Mechanical drive of a fast tracked vehicle: diesel, torque converter and automatic gearbox, a
 * propshaft to a steering differential (double differential) at the sprockets, final drives.
 * The pedal sets the engine's torque, as in a car. The steering path turns the tracks apart at a speed
 * set by the engine's, whatever the gear: tight turns in 1st, wide ones in top gear, a pivot in neutral.
 */
export interface MechanicalTrackSpec {
  /** Tractive force of both tracks together in 1st gear at full torque, converter locked, in newtons. */
  maxForce: number
  /** Belt speed difference (each track ± half of it) at full steer and the governed engine speed, in m/s. */
  steerSpeed: number
}

/** Steering difference ramps, in m/s²: steering in, and back out. */
const TURN_IN = 1.5
const TURN_OUT = 6
/** Steering wheel shown in the cab follows the stick at this rate, in strokes per second. */
const WHEEL_RATE = 4
/** Below this speed (m/s), no throttle: the brakes hold the vehicle. */
const HOLD_SPEED = 0.15
/** Service and parking brakes, per track, relative to `maxForce`. */
const BRAKE = 0.75
/** Engine braking and drag with the pedal released, per track, relative to `maxForce`. */
const COAST = 0.04
/** Steering path capacity per track, relative to `maxForce`: it brakes the inner track and drives the outer, geared
 * lower than the drive (the engine revved for it), so it pulls more than the gears do. */
const STEER_FORCE = 1.4
/** Engine speed share the driver revs for the steering path at full steer (a pivot, a slow turn). */
const PIVOT_REV = 0.6
/** The engine revs up for a pivot over this time constant, in seconds. */
const PIVOT_TAU = 0.3
/** Against the motion, past this speed (m/s), the pedal brakes (same as the gearbox's direction rule). */
const DIRECTION_SWITCH_SPEED = 0.6
const LOAD_TAU = 0.3
/**
 * Rotating parts' inertia as a share of the vehicle's mass: the tracks, road wheels and sprockets, plus
 * the engine and converter seen through the gear (times its ratio to top gear, squared).
 */
const TRACK_INERTIA = 0.15
const ENGINE_INERTIA = 0.08
const ACCEL_TAU = 0.15
/** The engine's push builds at most this share of `maxForce` per track per second. */
const PUSH_RISE = 0.6

export class MechanicalTrackDrive implements TrackDrive {
  readonly belt: [number, number] = [0, 0]
  readonly cap: [number, number] = [0, 0]
  readonly push: [number, number] = [0, 0]
  holding = true
  braked = false
  readonly lowRange = false
  readonly rangeRatio = 1
  /** The steering differential splits the torque evenly: no lock. */
  readonly diffLock = false
  readonly driven: boolean[]
  readonly force: number[]
  load = 0
  limit: DriveLimit = null
  steer = 0
  /** Steering as backing up (nose away from the steer) until the steer is let go: see `update`. */
  private steerBack = false
  readonly gearbox: Gearbox
  private readonly effective: DrivetrainState = { allWheelDrive: true, diffLock: false, lowRange: false }
  /** Ramped belt speed difference (each track ± it), in m/s. */
  private diff = 0
  /** Mean ground speed of the belts, last step, in m/s. */
  private mean = 0
  private grip = 0
  /** Engine speed the driver holds for a pivot, eased, in rpm (0 otherwise). */
  private pivotRpm = 0
  /** Forward speed last step (null before any) and acceleration, smoothed, in m/s and m/s². */
  private speed: number | null = null
  private accel = 0
  /** Engine push per track last step, in newtons (see `PUSH_RISE`). */
  private launch = 0

  constructor(
    readonly spec: MechanicalTrackSpec,
    engine: GearboxSpec,
    wheelCount: number,
    private readonly track: number,
  ) {
    this.driven = Array.from({ length: wheelCount }, () => true)
    this.force = Array.from({ length: wheelCount }, () => 0)
    this.gearbox = new Gearbox(engine)
  }

  get effectiveState(): Readonly<DrivetrainState> {
    return this.effective
  }

  update(input: DriveInput, dt: number, forwardSpeed: number, tuning: GearTuning, mass: number): void {
    const { spec, gearbox } = this
    if (this.speed !== null) this.accel += ((forwardSpeed - this.speed) / dt - this.accel) * (1 - Math.exp(-dt / ACCEL_TAU))
    this.speed = forwardSpeed
    const running = input.engineOn !== false
    // Stalled, the vehicle coasts down against the dead engine's drag; stopped, it stands.
    this.braked = input.handbrake
    const throttle = this.braked || !running ? 0 : clamp(input.throttle, -1, 1)
    const steer = this.braked || !running ? 0 : clamp(input.steer, -1, 1)
    this.steer += clamp(steer - this.steer, -WHEEL_RATE * dt, WHEEL_RATE * dt)
    gearbox.update(throttle, forwardSpeed, false, tuning, dt, running)
    const e = gearbox.spec
    const moving = Math.abs(forwardSpeed) > HOLD_SPEED
    // Steering, the driver revs the engine for the steering path (its rate follows the engine's speed):
    // a pivot in neutral, or a turn at a crawl, as quick as at speed.
    const pivot = running && steer !== 0 ? e.idleRpm + (e.maxRpm - e.idleRpm) * PIVOT_REV * Math.abs(steer) : 0
    this.pivotRpm += (pivot - this.pivotRpm) * (1 - Math.exp(-dt / PIVOT_TAU))
    gearbox.rpm = Math.max(gearbox.rpm, this.pivotRpm)
    // Backing up, the nose swings away from the steer, like a car's, and keeps doing so once stopped
    // until the steer is let go; a fresh pivot always turns toward it (reverse still selected from the
    // last manoeuvre does not count).
    this.steerBack = throttle < 0 || (throttle === 0 && steer !== 0 && (this.steerBack || forwardSpeed < -HOLD_SPEED))
    const dir = this.steerBack ? -1 : 1
    let diff = dir * steer * spec.steerSpeed * Math.min(1, gearbox.rpm / e.maxRpm) / 2
    const cap = turnDiffCap(this.mean, this.track)
    diff = clamp(diff, -cap, cap)
    const turn = Math.abs(diff) > Math.abs(this.diff) && diff * this.diff >= 0 ? TURN_IN : TURN_OUT
    this.diff += clamp(diff - this.diff, -turn * dt, turn * dt)
    const braking = throttle * forwardSpeed < 0 && Math.abs(forwardSpeed) > DIRECTION_SWITCH_SPEED
    this.holding = this.braked || (throttle === 0 && steer === 0 && !moving)
    const half = spec.maxForce / 2
    let push = 0
    let hold = 0
    if (this.holding) hold = half * BRAKE
    else if (braking) hold = half * BRAKE * Math.abs(throttle)
    else if (throttle !== 0) {
      push = (gearbox.gear === REVERSE ? -1 : 1) * half * gearbox.traction * gearbox.throttle
      // Speeding up also spins up the engine (through the gear's ratio), the tracks and the wheels: what
      // that takes is not left to push the vehicle.
      const r = gearbox.gear === REVERSE ? e.ratios[0]! : e.ratios[gearbox.gear]!
      const inertia = TRACK_INERTIA + ENGINE_INERTIA * (r / e.ratios[e.ratios.length - 1]!) ** 2
      const spin = (inertia * mass * Math.max(0, Math.sign(push) * this.accel)) / 2
      push -= Math.sign(push) * Math.min(Math.abs(push), spin)
    }
    else push = -Math.sign(forwardSpeed) * half * COAST * (moving ? 1 : 0)
    // The converter fills and the driver feeds the pedal in: the push builds over a couple of seconds
    // (and drops at once).
    const rise = PUSH_RISE * half * dt
    push = push * this.launch >= 0 && Math.abs(push) > Math.abs(this.launch) ? this.launch + Math.sign(push) * Math.min(rise, Math.abs(push) - Math.abs(this.launch)) : push
    this.launch = push
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1
      // Holding or braking: the belts brought to a stop; else they keep the mean the engine pushes,
      // apart by the steering path's difference.
      this.belt[side] = hold > 0 ? sign * this.diff * (this.holding ? 0 : 1) : this.mean + sign * this.diff
      this.push[side] = push
      this.cap[side] = hold > 0 ? hold : Math.abs(push) + half * STEER_FORCE
    }
  }

  report(_pushed: readonly [number, number], ground: readonly [number, number], slipping: boolean, dt: number): void {
    this.mean = (ground[0] + ground[1]) / 2
    const k = 1 - Math.exp(-dt / LOAD_TAU)
    const load = this.holding ? 0 : this.gearbox.throttle
    this.load += (load - this.load) * k
    this.grip += ((!this.holding && slipping ? 1 : 0) - this.grip) * k
    this.limit = this.grip > 0.5 ? 'grip' : null
  }

  reset(): void {
    this.belt[0] = this.belt[1] = 0
    this.push[0] = this.push[1] = 0
    this.diff = this.mean = this.steer = this.pivotRpm = this.accel = this.launch = 0
    this.steerBack = false
    this.speed = null
    this.load = this.grip = 0
    this.limit = null
  }
}
