import type { RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import { clamp, type Vec3 } from '@/game/core/math'
import { dot, rotate, rotateForward, toWorld, yawQuat } from './attitude'
import { computeDrive, type DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN, Drivetrain } from './drivetrain'
import { Steering } from './steering'
import { factorySpringScales, edgeRebound, springAccel, travelRatio } from './suspension'
import { add, applyGrip, guardTire, scale, sub } from './tireContact'
import { StandstillHold } from './standstillHold'
import { NOMINAL_PRESSURE, NOMINAL_TIRE, approachPressure, tireEffect } from './tirePressure'
import { createWheelStates, type VehicleSim, type WheelState } from './types'
import { boxInertia, buildWheelSpecs, totalMass, type IndependentSpec, type VehicleTuning, type WheelSpec } from './vehicleConfig'
import { WheelProbe, onPlane, restOnPlane, wheelAxis, wheelPlaneContact, type WheelProbeApi } from './wheelProbe'
import { ImpactAbsorber } from './impactAbsorber'
import { WheelColliders } from './wheelColliders'
import { assistRoll } from './rollAssist'
import { applyChassisMass, chassisMass, levelSprings, NO_HITCH_LOAD, withPointLoad, type HitchLoad } from './payload'

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }
const ZERO = { x: 0, y: 0, z: 0 }
const UP = { x: 0, y: 1, z: 0 }
const AIR_SPIN_DECAY = 0.98
/**
 * Steepest contact the suspension takes on: past it (an edge near hub height) the
 * reaction stops growing, so a wall stops the vehicle instead of launching it.
 */
const MIN_NORMAL_COS = 0.5

/** Fastest the ground can push a hub up (or let it drop) relative to the body, in m/s. */
const MAX_HUB_SPEED = 2.5

/**
 * Stroke of the bump stop and tire squash past full bump, in meters: the approach is stopped
 * progressively over it, without any spring back.
 */
const BUMP_STOP_STROKE = 0.06

/** Tire overlap with an obstacle the guard tolerates (m): the tread sits on edges, never in them. */
const GUARD_SLACK = 0.03
/** Share of a wall overlap pushed back out per step (gentle: no bounce). */
const WALL_PUSH_OUT = 0.1

/** Where a wheel meets the ground: spring length, contact point, and the wall it is held back by. */
interface GroundContact {
  length: number
  point: Vec3
  /** Ground normal when the wheel rests on a plane; otherwise rebuilt from the hub (edges). */
  normal?: Vec3
  wall: GroundContact | null
  /** The ground's body when it moves (a carrier's deck). */
  body: RigidBody | null
}

/** One wheel's ground reaction this step, kept for the grip pass. */
interface Support {
  point: Vec3
  normal: Vec3
  load: number
}

/**
 * Independent suspension: per corner, the wheel is swept down from the body
 * mount to find the ground (see WheelProbe); a coil-over along that ray carries the body, and the tire grip
 * model (shared with the solid axle) drives, brakes and steers it.
 * Wheels have no mass of their own.
 */
export class IndependentVehicle implements VehicleSim {
  readonly wheels: WheelSpec[]
  /** The wheels as solid cylinders against other bodies (see `WheelColliders`). */
  private readonly solidWheels: WheelColliders
  private readonly hubAt: Vec3 = { x: 0, y: 0, z: 0 }
  readonly wheelStates: WheelState[]
  readonly articulation: number[]
  private readonly probe: WheelProbe
  private readonly hits: (GroundContact | null)[]
  private readonly prevLength: (number | null)[]
  private readonly supports: (Support | null)[]
  private readonly spin: number[]
  private readonly hold: StandstillHold
  private steer = 0
  private readonly impacts: ImpactAbsorber
  readonly drivetrain: Drivetrain
  readonly steering: Steering
  tirePressure = NOMINAL_PRESSURE
  bumpSpeed = 0
  /** A wheel stood on something that moves (a carrier's deck) in the last step: the vehicle must not sleep. */
  onMovingGround = false
  /** Per wheel, the moving body it stood on in the last step (null: the static world, or in the air). */
  readonly wheelGround: (RigidBody | null)[] = []
  knockSpeed = 0
  payloadMass = 0
  /** Mass the anti-roll bars are rated for: the sprung body, its load and what rests on the hitch (see `setPayload`). */
  private rollMass: number
  /** Ground under the wheels at rest, chassis space (y). */
  private readonly groundY: number
  /** Height above the ground of what the bars carry (see `rollMass`): the roll assist's lever. */
  private rollHeight: number
  readonly bodies: readonly RigidBody[]
  /** Spring rate of each axle relative to the tuning's (see `factorySpringScales`); the load re-levels it (see `levelSprings`). */
  private readonly springScale: number[]

  constructor(
    private readonly world: World,
    rapier: WheelProbeApi,
    readonly chassis: RigidBody,
    readonly spec: IndependentSpec,
    tuning: VehicleTuning,
  ) {
    this.bodies = [chassis]
    this.rollMass = spec.mass
    this.groundY = spec.mountHeight - tuning.restLength - spec.wheelRadius
    this.rollHeight = spec.centerOfMass.y - this.groundY
    this.springScale = factorySpringScales(spec)
    chassis.setAdditionalMassProperties(spec.mass, spec.centerOfMass, boxInertia(spec), IDENTITY, true)
    // Otherwise only applied at the next world step.
    chassis.recomputeMassPropertiesFromColliders()
    this.probe = new WheelProbe(world, rapier, spec.wheelRadius, spec.wheelWidth)
    this.wheels = buildWheelSpecs(spec)
    this.solidWheels = new WheelColliders(world, rapier, chassis, this.wheels.length, spec.wheelRadius, spec.wheelWidth)
    this.wheelStates = createWheelStates(this.wheels.length, tuning.restLength)
    this.articulation = spec.axles.map(() => 0)
    this.hits = this.wheels.map(() => null)
    this.prevLength = this.wheels.map(() => null)
    this.supports = this.wheels.map(() => null)
    this.spin = this.wheels.map(() => 0)
    this.hold = new StandstillHold(this.wheels.length)
    this.drivetrain = new Drivetrain(this.wheels, this.spec.axles.length, this.spec.gearbox, totalMass(this.spec), this.spec.driveline)
    this.steering = new Steering(this.spec, this.wheels)
    this.impacts = new ImpactAbsorber(chassis, true)
  }

  applyTuning(): void {
    // Tuning is read every step.
  }

  setPayload(mass: number, center: Vec3, leveling: number, hitch: HitchLoad = NO_HITCH_LOAD): void {
    this.payloadMass = mass
    const props = chassisMass(this.spec, mass, center, this.spec.cargo?.halfExtents ?? center)
    applyChassisMass(this.chassis, props)
    // The springs carry the trailer's share at the hitch too; the body's mass does not change (the joint pushes).
    const sprung = withPointLoad(props, hitch.load, hitch.point)
    // Bars rated like the springs: a loaded body (a semitrailer, a tractor under one) rolls no more than empty.
    this.rollMass = sprung.mass
    this.rollHeight = sprung.centerOfMass.y - this.groundY
    levelSprings(this.spec, sprung, hitch.load > 0 ? Math.max(leveling, hitch.leveling) : leveling, this.springScale)
    this.drivetrain.setMass(totalMass(this.spec) + mass + hitch.towed)
  }

  forwardSpeed(): number {
    return dot(this.chassis.linvel(), rotateForward(this.chassis.rotation()))
  }

  step(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.bumpSpeed = 0
    this.onMovingGround = false
    this.wheelGround.fill(null)
    const { spec, chassis, wheels, wheelStates, hits } = this
    const drive = input.drivetrain ?? DEFAULT_DRIVETRAIN
    const speed = this.forwardSpeed()
    this.drivetrain.update(drive, input.throttle, speed, tuning, dt, input.engineOn !== false)
    const cmd = computeDrive(input, speed, this.steer, tuning, dt, wheels.length, this.drivetrain.gearbox.traction)
    this.drivetrain.split(cmd.engineForce, wheelStates, tuning, dt, rotateForward(chassis.rotation()).y)
    const wheelForce = this.drivetrain.force
    this.steer = cmd.steer
    this.steering.update(cmd.steer, input.rearSteer ?? false, speed, dt)
    this.hold.update(this.forwardSpeed(), cmd.engineForce !== 0 || input.freeRolling === true, input.handbrake)
    const cp = chassis.translation()
    const cq = chassis.rotation()
    const up = rotate(cq, UP)
    const down = scale(up, -1)
    const longest = tuning.restLength + tuning.maxTravel
    const shortest = tuning.restLength - tuning.maxTravel
    const r = spec.wheelRadius
    const massShare = (spec.mass + this.payloadMass) / wheels.length
    this.tirePressure = approachPressure(this.tirePressure, input.tirePressure ?? NOMINAL_PRESSURE, dt)
    const tire = tireEffect(this.tirePressure)
    // The suspension is tuned on road tires: only the squash beyond theirs moves the hub (negative when harder).
    const sink = tire.deflection - NOMINAL_TIRE.deflection

    // Sweep each wheel down its suspension axis; the hub stops where the tread first touches.
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const s = wheelStates[i]!
      s.steer = this.steering.angles[i]!
      const mount = toWorld(cp, cq, w.mount)
      // Starts one radius above the mount: an edge taller than full bump is still found, never inside the tire.
      const sweep = this.probe.cast(add(mount, scale(up, r)), down, longest + r, cq, s.steer, chassis)
      let contact: GroundContact | null = sweep && { length: sweep.distance - r, point: sweep.point, wall: null, body: sweep.body }
      if (contact) {
        // A wheel rolls up an edge below its axle, never one above it: that is a wall, and the ground
        // under the hub carries the wheel. (Past full bump it still climbs: the body takes the hit.)
        const floor = this.probe.floor(mount, down, longest + r, chassis)
        const floorLength = floor ? floor.distance - r : longest
        const aboveAxle = dot(sub(contact.point, add(mount, scale(down, floorLength))), up) > 0
        if (floor && aboveAxle) contact = { length: floorLength, point: floor.point, wall: contact, body: floor.body }
        else if (floor && onPlane(contact.point, floor)) {
          // The tread rests on the ground under the hub: place it on that plane exactly.
          contact = { length: restOnPlane(mount, down, floor, r) ?? contact.length, point: floor.point, normal: floor.normal, wall: null, body: floor.body }
        }

        // No tire spring here: the static squash lowers the hub on the ground (softer tires sit lower).
        contact.length = Math.min(contact.length + sink, longest)
      }
      hits[i] = contact
      s.suspensionLength = contact ? contact.length : longest
    }

    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const s = wheelStates[i]!
      const hit = hits[i]
      if (!hit) {
        s.inContact = false
        s.load = 0
        s.deflection = 0
        this.hold.release(i)
        s.travel = 0
        this.prevLength[i] = null
        this.spin[i]! *= AIR_SPIN_DECAY
        s.rotation -= this.spin[i]! * dt
        continue
      }

      const mount = toWorld(cp, cq, w.mount)
      // Stroke speed = the body's own motion + the ground pushing the hub. That second part is bounded:
      // a massless wheel would jump onto a log in one step and throw the body; a real hub cannot, so a
      // log met at speed squashes the tire for a few steps instead. The body settling is never held.
      const prev = this.prevLength[i]
      const bodyRate = -dot(chassis.velocityAtPoint(mount as Vector), down)
      const length = prev == null ? s.suspensionLength : Math.max(s.suspensionLength, prev + (bodyRate - MAX_HUB_SPEED) * dt)
      const rate = prev == null ? bodyRate : bodyRate + clamp((length - prev) / dt - bodyRate, -MAX_HUB_SPEED, MAX_HUB_SPEED)
      this.prevLength[i] = length
      const other = wheelStates[i ^ 1]!.suspensionLength
      // Anti-roll bar: shifts load toward the compressed side of the axle.
      const bar = (tuning.antiRoll * Math.atan2(other - length, spec.track)) / spec.track
      const springLoad = Math.max(0, springAccel(Math.max(length, shortest), rate, tuning, true) * this.springScale[w.axle]! * spec.mass + bar * this.rollMass)

      // The ground pushes along its normal; the arms carry what the spring does not. On a plane that
      // is the plane's normal: the chassis axis, tilted by any pitch, would push the body sideways.
      const hub = add(mount, scale(down, length))
      const plane = wheelPlaneContact(hub, hit.point, wheelAxis(cq, s.steer), up)
      const point = plane.point
      const normal = hit.normal ?? plane.normal
      const load = springLoad / Math.max(dot(normal, up), MIN_NORMAL_COS)
      let impulse = load * dt
      const vn = dot(chassis.velocityAtPoint(point as Vector), normal)
      if (length < shortest) {
        // Past full bump the contact stops the approach, and never springs back (a stiffer spring
        // there launches the vehicle off every tall edge). Progressively over the bump stop's stroke:
        // stopped dead in one step, a hub landing at full bump jolts the body at 10 g.
        this.bumpSpeed = Math.max(this.bumpSpeed, -vn)
        impulse += Math.max(0, -vn) * massShare * Math.min(1, (shortest - length) / BUMP_STOP_STROKE)
      }
      let push = scale(normal, impulse)
      if (!hit.normal) {
        // A rock edge met by the tread (not the ground under the hub): its push across the suspension
        // axis is mostly spent once the contact opens, instead of throwing the vehicle back off it.
        const lift = scale(up, dot(push, up))
        push = add(lift, scale(sub(push, lift), edgeRebound(vn)))
      }
      chassis.applyImpulseAtPoint(push, point, true)
      this.supports[i] = { point, normal, load }
      s.inContact = true
      s.load = load
      s.deflection = Math.max(0, sink)
      s.suspensionLength = Math.max(length, shortest)
      s.travel = travelRatio(length, tuning)
    }

    // Grip once every wheel carries its load: it then cancels all the sliding the supports caused,
    // instead of leaving the later wheels' share to creep on.
    for (let i = 0; i < wheels.length; i++) {
      const s = wheelStates[i]!
      const support = this.supports[i]
      if (!hits[i] || !support) continue
      // On a moving deck the tire grips relative to it, and no world anchor holds it still.
      const ground = hits[i]!.body?.velocityAtPoint(support.point as Vector) ?? null
      if (ground) this.onMovingGround = true
      this.wheelGround[i] = hits[i]!.body
      const vLong = applyGrip(
        chassis,
        {
          point: support.point,
          normal: support.normal,
          carrier: cq,
          steer: s.steer,
          load: support.load,
          driveForce: wheelForce[i]!,
          brake: wheelForce[i] !== 0 ? 0 : cmd.brake,
          hold: ground ? null : this.hold.target(i, support.point),
          ground,
          tire,
        },
        massShare,
        tuning,
        dt,
      )
      // Locked by the parking brake, otherwise rolling with the ground.
      // Rolling radius: the hub sits `sink` closer to the ground than on road tires.
      this.spin[i] = input.handbrake ? 0 : vLong / (r - sink)
      s.rotation -= this.spin[i]! * dt
    }

    // Walls last, once every wheel has pushed: they must leave no approach speed to creep on.
    for (let i = 0; i < wheels.length; i++) {
      const wall = hits[i]?.wall
      if (!wall) continue
      const mount = toWorld(cp, cq, wheels[i]!.mount)
      const hub = add(mount, scale(down, hits[i]!.length))
      this.stopAtWall(wall, hub, wheelAxis(cq, wheelStates[i]!.steer), up, massShare, dt)
    }
    // Then any face the sweeps missed (beside the tire, or too tall for them): the tire stays out of it.
    for (let i = 0; i < wheels.length; i++) {
      const hub = add(toWorld(cp, cq, wheels[i]!.mount), scale(down, wheelStates[i]!.suspensionLength))
      const overlap = this.probe.overlap(hub, cq, wheelStates[i]!.steer, chassis)
      if (overlap) guardTire(chassis, overlap, hub, r, up, GUARD_SLACK, dt)
    }

    // Hub height difference across each axle (hubs hang suspensionLength below the mounts).
    for (let a = 0; a < this.articulation.length; a++) {
      const left = wheelStates[a * 2]!.suspensionLength
      const right = wheelStates[a * 2 + 1]!.suspensionLength
      this.articulation[a] = Math.atan2(right - left, spec.track)
    }
    if (tuning.rollAssist) assistRoll(chassis, tuning.rollAssist, dt, this.rollMass, this.rollHeight)
    // The solid wheels where the suspension left the hubs (chassis space: straight down from the mounts).
    for (let i = 0; i < wheels.length; i++) {
      const m = wheels[i]!.mount
      this.hubAt.x = m.x
      this.hubAt.y = m.y - wheelStates[i]!.suspensionLength
      this.hubAt.z = m.z
      this.solidWheels.place(i, this.hubAt, wheelStates[i]!.steer)
    }
    this.impacts.capture(this.world, dt)
  }

  afterStep(): number {
    this.impacts.apply(this.world)
    this.knockSpeed = this.impacts.knockSpeed
    return this.impacts.crashEnergy
  }

  /**
   * The tread against a face it cannot climb (`hub`: where the wheel actually rides): cancels the
   * approach across the suspension axis, and eases any overlap back out.
   */
  private stopAtWall(wall: GroundContact, hub: Vec3, axis: Vec3, up: Vec3, massShare: number, dt: number): void {
    const { point, normal, distance } = wheelPlaneContact(hub, wall.point, axis, up)
    const across = sub(normal, scale(up, dot(normal, up)))
    const k = Math.hypot(across.x, across.y, across.z)
    if (k < 1e-3) return
    const n = scale(across, 1 / k)
    const overlap = Math.max(0, this.spec.wheelRadius - distance)
    const target = (WALL_PUSH_OUT * overlap) / dt
    const vn = dot(this.chassis.velocityAtPoint(point as Vector), n)
    if (vn < target) this.chassis.applyImpulseAtPoint(scale(n, (target - vn) * massShare), point, true)
  }

  resetPose(position: Vec3, yaw: number): void {
    this.chassis.setTranslation(position, true)
    this.chassis.setRotation(yawQuat(yaw), true)
    this.chassis.setLinvel(ZERO, true)
    this.chassis.setAngvel(ZERO, true)
    this.prevLength.fill(null)
    this.steer = 0
    this.steering.reset()
    this.hold.reset()
  }

  hubPosition(i: number, out: Vec3): Vec3 {
    const m = this.wheels[i]!.mount
    this.hubAt.x = m.x
    this.hubAt.y = m.y - this.wheelStates[i]!.suspensionLength
    this.hubAt.z = m.z
    return Object.assign(out, toWorld(this.chassis.translation(), this.chassis.rotation(), this.hubAt))
  }

  dispose(): void {
    // Besides the bodies, which React owns: the solid wheels.
    this.solidWheels.dispose()
  }
}
