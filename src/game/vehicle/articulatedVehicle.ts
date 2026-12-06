import type { RigidBody, World } from '@dimforge/rapier3d-compat'
import { clamp, lerp, type Vec3 } from '@/game/core/math'
import { rotate, toWorld } from './attitude'
import type { DriveInput } from './driveLogic'
import type { HitchLoad } from './payload'
import { applyChassisMass, chassisMass, type MassProperties } from './payload'
import { IndependentVehicle } from './independentVehicle'
import { swingPoint } from './slew'
import type { GroundContact, Support } from './sprungVehicle'
import { springAccel } from './suspension'
import { scale, sub } from './tireContact'
import type { VehicleSim } from './types'
import type { ArticulationSpec, IndependentSpec, VehicleTuning } from './vehicleConfig'
import type { WheelProbeApi } from './wheelProbe'

const UP: Vec3 = { x: 0, y: 1, z: 0 }
/** The center of mass is moved again once the hinge has turned this much since (rad): not every step of a fold. */
const MASS_STEP = 0.01
const G = 9.81
/** The steering rams reach full speed over this time once steered (ease in), in seconds. */
const STEER_EASE_IN = 0.5
/** And stop over this time once let go, or before reaching full lock (ease out), in seconds. */
const STEER_EASE_OUT = 0.25

/** Whether a point at chassis `z` belongs to the front frame: ahead of the hinge pin. */
export const onFrontFrame = (a: ArticulationSpec, z: number): boolean => z < a.pivotZ

/**
 * Articulated steering (see `ArticulationSpec`), one rigid body for both frames: the chassis is the rear frame,
 * and the front frame's wheel mounts swing about the hinge as the steering command folds it. The tires feel that
 * swing (the front contacts move over the ground), so folding at a standstill swings both frames, the heavier
 * rear one less, as on a real loader; the front frame's mass swings along. The hinge's rams hold it where it was
 * steered (no self-centering), and only move with the engine running: their pump is driven by it.
 * The front axle has no springs: its hubs stay fixed to the frame, only the tires squash, and a wheel over a hole
 * leaves the ground. The rear axle is a rigid beam on coil springs: across it, the springs `springSpacing` apart
 * resist roll less than the wheels' own track would.
 */
export class ArticulatedVehicle extends IndependentVehicle {
  readonly articulationSpec: ArticulationSpec
  /** The front frame's yaw against the rear one, in radians, positive turning left (seen from above, as `Slew.angle`). */
  angle = 0
  /** Folding rate as of the last step, rad/s, same sign as `angle`. */
  rate = 0
  private readonly straight: Vec3[]
  private readonly front: boolean[]
  /** Rear beam: roll stiffness at the wheels relative to springs at the wheels, (spring spacing / half track)². */
  private readonly beamRoll: number
  /** Hinge angle the rams hold, in the steering command's sign (positive right), rad. */
  private held = 0
  /** Rate the rams move the held angle at, rad/s, same sign. */
  private holdRate = 0
  private readonly input: DriveInput = { throttle: 0, steer: 0, handbrake: false }
  /**
   * Front hubs' drop below their mounts with the tires unloaded, in meters: where the frame holds them. Level at rest
   * with the rear axle sagging on its springs (see `frontTuning`).
   */
  frontLength = 0
  private frontTuning: VehicleTuning | null = null
  private frontFor: VehicleTuning | null = null
  /** The body's mass with the frames in line (see `setPayload`), and the hinge angle its center was last moved for. */
  private props: MassProperties
  private massAngle = 0
  private readonly frontAt: Vec3 = { x: 0, y: 0, z: 0 }
  /** The body's center of mass in chassis space, moved with the front frame as it swings. */
  readonly centerOfMass: Vec3

  constructor(world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: IndependentSpec & { articulation: ArticulationSpec }, tuning: VehicleTuning) {
    super(world, rapier, chassis, spec, tuning)
    const a = spec.articulation
    this.articulationSpec = a
    this.straight = this.wheels.map((w) => ({ ...w.mount }))
    this.front = this.wheels.map((w) => onFrontFrame(a, w.mount.z))
    this.beamRoll = (spec.springSpacing / (spec.track / 2)) ** 2
    this.frontOf(tuning)
    this.props = chassisMass(spec, 0, spec.centerOfMass, spec.centerOfMass)
    this.centerOfMass = { ...this.props.centerOfMass }
  }

  setPayload(mass: number, center: Vec3, leveling: number, hitch?: HitchLoad): void {
    super.setPayload(mass, center, leveling, hitch)
    this.props = chassisMass(this.spec, mass, center, this.spec.cargo?.halfExtents ?? center)
    this.massAngle = NaN
  }

  /**
   * The front frame's mass swings with it: the center of mass follows (the inertia is kept). Folded, it moves toward
   * the side the front wheels went, inside the triangle the rear axle's trunnion and the front wheels make.
   */
  private shiftMass(): void {
    if (Math.abs(this.angle - this.massAngle) < MASS_STEP) return
    this.massAngle = this.angle
    const { mass, center } = this.articulationSpec.front
    const at = swingPoint(this.angle, center, this.frontAt, this.articulationSpec.pivotZ)
    const k = mass / this.props.mass
    const c = this.props.centerOfMass
    const com = this.centerOfMass
    com.x = c.x + k * (at.x - center.x)
    com.y = c.y
    com.z = c.z + k * (at.z - center.z)
    applyChassisMass(this.chassis, { ...this.props, centerOfMass: com })
  }

  /** The front tires as a spring for `tuning`: their own rate and damping, at the length that keeps the body level. */
  private frontOf(tuning: VehicleTuning): VehicleTuning {
    if (tuning === this.frontFor && this.frontTuning) return this.frontTuning
    const tire = this.articulationSpec.frontTire
    // Every spring sags g / (wheels · rate) under its share (see `axleSpringScales`).
    const n = this.wheels.length
    this.frontLength = tuning.restLength - G / (n * tuning.stiffness) + G / (n * tire.stiffness)
    this.frontFor = tuning
    this.frontTuning = { ...tuning, stiffness: tire.stiffness, compression: tire.damping, relaxation: tire.damping, restLength: this.frontLength, maxTravel: tire.squash }
    return this.frontTuning
  }

  protected drive(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.frontOf(tuning)
    // The rams hold the hinge: the driver's steer moves it up to the steering rate, only with the engine (the pump)
    // running; it is never brought back to the middle. At speed it may fold less (the tuning's fade).
    const speed = Math.abs(this.forwardSpeed())
    const reach = tuning.maxSteer * lerp(1, tuning.highSpeedSteer, clamp(speed / tuning.steerFadeSpeed, 0, 1))
    const powered = input.engineOn !== false
    // No pump, no flow: the rams stop dead.
    if (!powered) this.holdRate = 0
    this.held = clamp(this.held + this.easeSteer(powered ? clamp(input.steer, -1, 1) : 0, reach, tuning.steerRate, dt) * dt, -reach, reach)
    Object.assign(this.input, input)
    // The command the drive logic steers toward: the held angle (frozen where it stands without the engine).
    this.input.steer = powered ? this.held / reach : this.steering.lead / reach
    super.drive(this.input, tuning, dt)
    const { wheels, wheelStates, steering, straight, front } = this
    // The steering command is the hinge's angle (positive right); the front wheels point along their frame.
    const steer = steering.lead
    const angle = -steer
    this.rate = (angle - this.angle) / dt
    this.angle = angle
    const pivot = this.articulationSpec.pivotZ
    for (let i = 0; i < wheels.length; i++) {
      const a = front[i] ? steer : 0
      if (front[i]) swingPoint(angle, straight[i]!, wheels[i]!.mount, pivot)
      steering.angles[i] = a
      wheelStates[i]!.steer = a
    }
    this.shiftMass()
    // Folding moves the contacts: no standstill anchor may hold them (the parking brake still does).
    if (this.rate !== 0 && !input.handbrake) this.hold.reset()
  }

  protected grip(i: number, support: Support, ground: Vec3 | null, hold: Vec3 | null, massShare: number, input: DriveInput, tuning: VehicleTuning, dt: number): number {
    if (!this.front[i] || this.rate === 0) return super.grip(i, support, ground, hold, massShare, input, tuning, dt)
    // The swing's own speed at the contact: the tire slides over the ground by that much more than the chassis does.
    const cq = this.chassis.rotation()
    const axis = toWorld(this.chassis.translation(), cq, { x: 0, y: 0, z: this.articulationSpec.pivotZ })
    // ω × r, ω along the chassis' up axis.
    const w = scale(rotate(cq, UP), this.rate)
    const r = sub(support.point, axis)
    const swing = { x: w.y * r.z - w.z * r.y, y: w.z * r.x - w.x * r.z, z: w.x * r.y - w.y * r.x }
    const g = ground ? sub(ground, swing) : scale(swing, -1)
    return super.grip(i, support, g, input.handbrake ? hold : null, massShare, input, tuning, dt)
  }

  /**
   * The rams' rate this step, toward `steer` × `max` (rad/s): eased in from rest, eased out when let go, and slowed in
   * time to stop at full lock (`reach`).
   */
  private easeSteer(steer: number, reach: number, max: number, dt: number): number {
    const accel = max / STEER_EASE_IN
    const brake = max / STEER_EASE_OUT
    let target = steer * max
    // The fastest rate the brake still stops within what is left to the lock.
    const room = target >= 0 ? reach - this.held : reach + this.held
    target = Math.sign(target) * Math.min(Math.abs(target), Math.sqrt(2 * brake * Math.max(0, room)))
    const speedingUp = Math.abs(target) > Math.abs(this.holdRate) && target * this.holdRate >= 0
    const dv = (speedingUp ? accel : brake) * dt
    this.holdRate += clamp(target - this.holdRate, -dv, dv)
    return this.holdRate
  }

  /** Front wheels: found only within the tires' reach under the fixed hubs (they never droop). */
  protected sense(i: number, mount: Vec3, up: Vec3, down: Vec3, longest: number): GroundContact | null {
    return super.sense(i, mount, up, down, this.front[i] ? this.frontLength : longest)
  }

  /**
   * Front: the tire alone. Rear: the beam's springs, heave in full, roll by `beamRoll` (springs inside the track).
   * No anti-roll bar either way.
   */
  protected suspensionLoad(i: number, length: number, rate: number, tuning: VehicleTuning): number {
    const axle = this.wheels[i]!.axle
    const scale = this.springScale[axle]! * this.spec.mass
    if (this.front[i]) return Math.max(0, springAccel(length, rate, this.frontOf(tuning), true) * scale)
    const other = this.wheelStates[i ^ 1]!.suspensionLength
    const stroke = (length + other) / 2 + ((length - other) / 2) * this.beamRoll
    return Math.max(0, springAccel(stroke, rate, tuning, true) * scale)
  }

  /** The front tires' squash shows on them: the hubs stay put on the frame. */
  protected afterGrip(): void {
    for (let i = 0; i < this.wheels.length; i++) {
      const s = this.wheelStates[i]!
      if (this.front[i] && s.inContact) s.deflection = Math.max(0, this.frontLength - s.suspensionLength)
    }
  }

  protected resetDrive(): void {
    super.resetDrive()
    this.held = 0
    this.holdRate = 0
    this.angle = 0
    this.rate = 0
    this.shiftMass()
    for (let i = 0; i < this.wheels.length; i++) Object.assign(this.wheels[i]!.mount, this.straight[i]!)
  }
}

export const isArticulated = (sim: VehicleSim | null): sim is ArticulatedVehicle => sim instanceof ArticulatedVehicle

/** The wheeled simulation a spec calls for: articulated steering when it has one, else steered wheels. */
export const createIndependentSim = (world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: IndependentSpec, tuning: VehicleTuning): IndependentVehicle =>
  spec.articulation ? new ArticulatedVehicle(world, rapier, chassis, spec as IndependentSpec & { articulation: ArticulationSpec }, tuning) : new IndependentVehicle(world, rapier, chassis, spec, tuning)
