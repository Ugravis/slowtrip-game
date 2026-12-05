import type { RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { dot, rotate } from './attitude'
import type { DriveInput } from './driveLogic'
import { HydrostaticDrive } from './hydrostatic'
import { SprungVehicle, type Support } from './sprungVehicle'
import { Steering } from './steering'
import { add, scale, sub } from './tireContact'
import { solveTrack } from './trackContact'
import { NOMINAL_PRESSURE } from './tirePressure'
import type { TrackedSpec, VehicleTuning } from './vehicleConfig'
import type { WheelProbeApi } from './wheelProbe'

const GRAVITY = { x: 0, y: -9.81, z: 0 }
const UP = { x: 0, y: 1, z: 0 }
const FORWARD = { x: 0, y: 0, z: -1 }
/** Grip across the belt relative to along it: the grousers dig along, the patch skids across. */
const SIDE_GRIP = 0.6
/** Belt and road wheel losses on firm ground (drag force / load). */
const TRACK_ROLLING = 0.03

const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const normalize = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z)
  return l > 1e-9 ? scale(a, 1 / l) : a
}

/**
 * Tracked vehicle: each road wheel is a sprung contact (see `SprungVehicle`) where the belt meets the
 * ground. A hydrostatic motor per side drives its belt at the commanded speed (see `HydrostaticDrive`),
 * and the vehicle turns by running the belts at different speeds: the patches skid sideways, which
 * the friction ellipse of `solveTrack` resists (the turning resistance of a tracked vehicle).
 */
export class TrackedVehicle extends SprungVehicle<TrackedSpec> {
  readonly drivetrain: HydrostaticDrive
  /** Fixed: tracks steer by skidding. The cockpit's lead angle stays centered. */
  readonly steering: Steering
  readonly tirePressure = NOMINAL_PRESSURE
  /** Actual belt speed per side (left, right), in m/s, as of the last step: rendering. */
  readonly trackSpeed: [number, number] = [0, 0]
  private readonly sideLoad: [number, number] = [0, 0]
  private readonly pushed: [number, number] = [0, 0]
  private readonly ground: [number, number] = [0, 0]
  private readonly touching: [number, number] = [0, 0]
  private readonly slipping: [boolean, boolean] = [false, false]
  private loadsReady = false

  constructor(world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: TrackedSpec, tuning: VehicleTuning) {
    super(world, rapier, chassis, spec, tuning)
    this.drivetrain = new HydrostaticDrive(spec.hydrostatic, spec.gearbox, this.wheels.length)
    this.steering = new Steering(spec, this.wheels)
    // The belt bridges the middle road wheels; only the ends meet faces head-on.
    const last = spec.axles.length - 1
    for (let i = 0; i < this.wheels.length; i++) this.guarded[i] = this.wheels[i]!.axle === 0 || this.wheels[i]!.axle === last
  }

  protected massChanged(): void {
    // The drive is a speed servo: its caps do not depend on the mass it moves.
  }

  protected drive(input: DriveInput, _tuning: VehicleTuning, dt: number): void {
    this.drivetrain.update(input, dt)
    this.hold.update(this.forwardSpeed(), !this.drivetrain.holding || input.freeRolling === true, this.drivetrain.braked)
    this.sink = 0
    this.loadsReady = false
    for (let side = 0; side < 2; side++) {
      this.pushed[side] = 0
      this.ground[side] = 0
      this.touching[side] = 0
      this.slipping[side] = false
    }
  }

  /** Each side's ground load this step, once the supports are in: shares the motor's cap by load. */
  private sumLoads(): void {
    this.sideLoad[0] = this.sideLoad[1] = 0
    for (let i = 0; i < this.wheels.length; i++) {
      const s = this.wheelStates[i]!
      if (s.inContact) this.sideLoad[this.wheels[i]!.side < 0 ? 0 : 1] += s.load
    }
    this.loadsReady = true
  }

  protected grip(i: number, support: Support, ground: Vec3 | null, hold: Vec3 | null, massShare: number, _input: DriveInput, tuning: VehicleTuning, dt: number): number {
    if (!this.loadsReady) this.sumLoads()
    const { chassis, drivetrain } = this
    const side = this.wheels[i]!.side < 0 ? 0 : 1
    const n = support.normal
    const q = chassis.rotation()
    const heading = rotate(q, FORWARD)
    const fwd = normalize(sub(heading, scale(n, dot(heading, n))))
    const lat = normalize(cross(fwd, n))
    const abs = chassis.velocityAtPoint(support.point as Vector)
    const raw = ground ? sub(abs, ground) : abs
    const v = hold ? sub(raw, hold) : raw
    const vLong = dot(v, fwd)
    const share = this.sideLoad[side]! > 0 ? support.load / this.sideLoad[side]! : 0
    const out = solveTrack({
      load: support.load,
      vLong,
      vLat: dot(v, lat),
      gLong: dot(GRAVITY, fwd),
      gLat: dot(GRAVITY, lat),
      belt: drivetrain.holding ? 0 : drivetrain.belt[side]!,
      cap: drivetrain.cap[side]! * share,
      massShare,
      friction: tuning.frictionSlip,
      sideFriction: tuning.frictionSlip * SIDE_GRIP,
      rolling: TRACK_ROLLING,
      dt,
    })
    chassis.applyImpulseAtPoint(scale(fwd, out.longImpulse), support.point, true)
    const up = rotate(q, UP)
    chassis.applyImpulseAtPoint(scale(lat, out.latImpulse), add(support.point, scale(up, tuning.rollCenter)), true)
    const force = out.driveImpulse / dt
    drivetrain.force[i] = force
    this.pushed[side] += force
    const rawLong = dot(raw, fwd)
    this.ground[side] += rawLong
    this.touching[side]++
    if (out.slipping) this.slipping[side] = true
    // The road wheels roll on the belt, which lies still on the ground unless it slips.
    return (hold ? 0 : rawLong) / this.spec.wheelRadius
  }

  protected afterGrip(dt: number): void {
    const d = this.drivetrain
    for (let side = 0; side < 2; side++) {
      const count = this.touching[side]!
      this.ground[side] = count > 0 ? this.ground[side]! / count : d.belt[side]!
      // A slipping (or airborne) belt runs at its command; a gripping one at the ground's speed.
      this.trackSpeed[side] = d.holding ? 0 : count === 0 || this.slipping[side] ? d.belt[side]! : this.ground[side]!
    }
    for (let i = 0; i < this.wheels.length; i++) if (!this.wheelStates[i]!.inContact) d.force[i] = 0
    d.report(this.pushed, this.ground, this.slipping[0] || this.slipping[1], dt)
  }

  protected resetDrive(): void {
    this.drivetrain.reset()
    this.trackSpeed[0] = this.trackSpeed[1] = 0
  }
}
