import type { RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import { clamp, type Vec3 } from '@/game/core/math'
import { dot, rotate, rotateForward, toWorld, yawQuat } from './attitude'
import type { DriveInput } from './driveLogic'
import type { Steering } from './steering'
import { factorySpringScales, edgeRebound, springAccel, travelRatio } from './suspension'
import { add, guardTire, scale, sub } from './tireContact'
import { StandstillHold } from './standstillHold'
import { createWheelStates, type PowertrainView, type VehicleSim, type WheelState } from './types'
import { boxInertia, buildWheelSpecs, type IndependentSpec, type TrackedSpec, type VehicleTuning, type WheelSpec } from './vehicleConfig'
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
/** Fastest ground left past full bump is pushed back out (see `bumpPushOut`), in m/s. */
const MAX_BUMP_PUSH_OUT = 0.5

/** Tire overlap with an obstacle the guard tolerates (m): the tread sits on edges, never in them. */
const GUARD_SLACK = 0.03
/** Share of a wall overlap pushed back out per step (gentle: no bounce). */
const WALL_PUSH_OUT = 0.1

/** Where a wheel meets the ground: spring length, contact point, and the wall it is held back by. */
export interface GroundContact {
  length: number
  point: Vec3
  /** Ground normal when the wheel rests on a plane; otherwise rebuilt from the hub (edges). */
  normal?: Vec3
  wall: GroundContact | null
  /** The ground's body when it moves (a carrier's deck). */
  body: RigidBody | null
}

/** One wheel's ground reaction this step, kept for the grip pass. */
export interface Support {
  point: Vec3
  normal: Vec3
  load: number
}

/**
 * Wheels sprung straight from the body: per wheel, it is swept down from its mount to find the ground
 * (see WheelProbe), and a coil-over along that ray carries the body. Wheels have no mass of their own.
 * Subclasses drive them: `drive` before the wheels touch down, `grip` per wheel once all carry their load.
 */
export abstract class SprungVehicle<S extends IndependentSpec | TrackedSpec = IndependentSpec | TrackedSpec> implements VehicleSim {
  readonly wheels: WheelSpec[]
  /** The wheels as solid cylinders against other bodies (see `WheelColliders`). */
  private readonly solidWheels: WheelColliders
  private readonly hubAt: Vec3 = { x: 0, y: 0, z: 0 }
  readonly wheelStates: WheelState[]
  readonly articulation: number[]
  private readonly probe: WheelProbe
  /** Per wheel, where it meets the ground this step (see `sense`, `linkContacts`). */
  protected readonly hits: (GroundContact | null)[]
  private readonly prevLength: (number | null)[]
  private readonly supports: (Support | null)[]
  private readonly spin: number[]
  protected readonly hold: StandstillHold
  private readonly impacts: ImpactAbsorber
  abstract readonly drivetrain: PowertrainView
  abstract readonly steering: Steering
  abstract readonly tirePressure: number
  /**
   * Wheel hub drop beyond the suspension's own this step, in meters (soft tires sit lower; negative
   * when harder): set by `drive`.
   */
  protected sink = 0
  /**
   * Per wheel: also kept out of faces beside its tread (an overlap query each step). All by default;
   * a subclass may spare wheels whose neighbors cover them.
   */
  protected readonly guarded: boolean[]
  /**
   * Rate (1/s) at which ground left past full bump is pushed back out of the wheel: 0 by default (a tire
   * squashes over a rock). Belts cannot: a log under a bottomed road wheel lifts the hull.
   */
  protected bumpPushOut = 0
  /**
   * Per wheel, the direction its hub drops along as the spring extends, chassis space (unit): straight
   * down by default. A trailing arm's wheel drops forward along its arc too (see `TrackedVehicle`).
   */
  protected readonly droop: Vec3[]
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
  protected readonly springScale: number[]

  constructor(
    private readonly world: World,
    rapier: WheelProbeApi,
    readonly chassis: RigidBody,
    readonly spec: S,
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
    this.guarded = this.wheels.map(() => true)
    this.droop = this.wheels.map(() => ({ x: 0, y: -1, z: 0 }))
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
    this.massChanged(mass + hitch.towed)
  }

  /** The body took on or dropped `extra` kg (payload, towed weight) besides its own. */
  protected abstract massChanged(extra: number): void

  /**
   * Drive for this step, before the wheels touch down: sets each wheel's `steer` and `this.sink`,
   * and updates `this.hold`.
   */
  protected abstract drive(input: DriveInput, tuning: VehicleTuning, dt: number): void

  /**
   * Grip of wheel `i` on the ground: `ground` the ground's velocity when it moves, `hold` the
   * standstill target (see `StandstillHold`). Returns the wheel's spin, in rad/s.
   */
  protected abstract grip(i: number, support: Support, ground: Vec3 | null, hold: Vec3 | null, massShare: number, input: DriveInput, tuning: VehicleTuning, dt: number): number

  /**
   * Where wheel `i` meets the ground, from its spring mount at `mount` (world) down to `longest`
   * (spring length at full droop), or null in the air. The wheel's own sweep by default.
   */
  protected sense(i: number, mount: Vec3, up: Vec3, down: Vec3, longest: number): GroundContact | null {
    const { chassis } = this
    const cq = chassis.rotation()
    const r = this.spec.wheelRadius
    // Starts one radius above the mount: an edge taller than full bump is still found, never inside the tire.
    const sweep = this.probe.cast(add(mount, scale(up, r)), down, longest + r, cq, this.wheelStates[i]!.steer, chassis)
    let contact: GroundContact | null = sweep && { length: sweep.distance - r, point: sweep.point, wall: null, body: sweep.body }
    if (!contact) return null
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
    contact.length = Math.min(contact.length + this.sink, longest)
    return contact
  }

  /**
   * Once every wheel sensed the ground, before any spring pushes: wheels that move together (a bogie's
   * pair, a rigid track frame) may set their `hits` and spring lengths here. Nothing by default.
   */
  protected linkContacts(_tuning: VehicleTuning, _dt: number): void {}

  /**
   * Load on wheel `i`'s spring, in newtons, at `length` stroking at `rate` (m/s, positive extending).
   * By default its own coil-over, plus the anti-roll bar across its axle.
   */
  protected suspensionLoad(i: number, length: number, rate: number, tuning: VehicleTuning): number {
    const { spec, wheelStates } = this
    const other = wheelStates[i ^ 1]!.suspensionLength
    // Anti-roll bar: shifts load toward the compressed side of the axle.
    const bar = (tuning.antiRoll * Math.atan2(other - length, spec.track)) / spec.track
    const shortest = tuning.restLength - tuning.maxTravel
    return Math.max(0, springAccel(Math.max(length, shortest), rate, tuning, true) * this.springScale[this.wheels[i]!.axle]! * spec.mass + bar * this.rollMass)
  }

  /** Wheel `i`'s droop direction in world space, the body turned by `cq`. */
  protected droopOf(i: number, cq: { x: number; y: number; z: number; w: number }): Vec3 {
    return rotate(cq, this.droop[i]!)
  }

  /** Wheel `i`'s hub, chassis space: down its droop direction from its mount by its spring length. */
  hubLocal(i: number, out: Vec3): Vec3 {
    const m = this.wheels[i]!.mount
    const d = this.droop[i]!
    const l = this.wheelStates[i]!.suspensionLength
    out.x = m.x + d.x * l
    out.y = m.y + d.y * l
    out.z = m.z + d.z * l
    return out
  }

  /** After every wheel gripped; nothing by default. */
  protected afterGrip(_dt: number): void {}

  /** Drive state back to rest (see `resetPose`). */
  protected abstract resetDrive(): void

  forwardSpeed(): number {
    return dot(this.chassis.linvel(), rotateForward(this.chassis.rotation()))
  }

  step(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.bumpSpeed = 0
    this.onMovingGround = false
    this.wheelGround.fill(null)
    const { spec, chassis, wheels, wheelStates, hits } = this
    this.drive(input, tuning, dt)
    const sink = this.sink
    const cp = chassis.translation()
    const cq = chassis.rotation()
    const up = rotate(cq, UP)
    const longest = tuning.restLength + tuning.maxTravel
    const shortest = tuning.restLength - tuning.maxTravel
    const r = spec.wheelRadius
    const massShare = (spec.mass + this.payloadMass) / wheels.length

    // Sweep each wheel down its suspension axis; the hub stops where the tread first touches.
    for (let i = 0; i < wheels.length; i++) {
      const down = this.droopOf(i, cq)
      const contact = this.sense(i, toWorld(cp, cq, wheels[i]!.mount), scale(down, -1), down, longest)
      hits[i] = contact
      wheelStates[i]!.suspensionLength = contact ? contact.length : longest
    }
    this.linkContacts(tuning, dt)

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
      const down = this.droopOf(i, cq)
      // Stroke speed = the body's own motion + the ground pushing the hub. That second part is bounded:
      // a massless wheel would jump onto a log in one step and throw the body; a real hub cannot, so a
      // log met at speed squashes the tire for a few steps instead. The body settling is never held.
      const prev = this.prevLength[i]
      // Only the body rising off the ground strokes the spring: a slanted stroke (a trailing arm's) stays
      // put while the body moves along, its wheel rolling.
      const bodyRate = dot(chassis.velocityAtPoint(mount as Vector), up) / -dot(up, down)
      const length = prev == null ? s.suspensionLength : Math.max(s.suspensionLength, prev + (bodyRate - MAX_HUB_SPEED) * dt)
      const rate = prev == null ? bodyRate : bodyRate + clamp((length - prev) / dt - bodyRate, -MAX_HUB_SPEED, MAX_HUB_SPEED)
      this.prevLength[i] = length
      const springLoad = this.suspensionLoad(i, length, rate, tuning)

      // The ground pushes along its normal; the arms carry what the spring does not. On a plane that
      // is the plane's normal: the chassis axis, tilted by any pitch, would push the body sideways.
      const hub = add(mount, scale(down, length))
      const plane = wheelPlaneContact(hub, hit.point, wheelAxis(cq, s.steer), up)
      const point = plane.point
      const normal = hit.normal ?? plane.normal
      // The spring holds the hub along its stroke; the arms take the rest of the ground's push.
      const load = springLoad / Math.max(-dot(normal, down), MIN_NORMAL_COS)
      let impulse = load * dt
      const vn = dot(chassis.velocityAtPoint(point as Vector), normal)
      if (length < shortest) {
        // Past full bump the contact stops the approach, and never springs back (a stiffer spring
        // there launches the vehicle off every tall edge). Progressively over the bump stop's stroke:
        // stopped dead in one step, a hub landing at full bump jolts the body at 10 g.
        this.bumpSpeed = Math.max(this.bumpSpeed, -vn)
        // Where the ground stays past the stop (a belt bottomed on a log), it is eased back out.
        const out = Math.min(this.bumpPushOut * (shortest - length), MAX_BUMP_PUSH_OUT)
        impulse += Math.max(0, out - vn) * massShare * Math.min(1, (shortest - length) / BUMP_STOP_STROKE)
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
      this.spin[i] = this.grip(i, support, ground, ground ? null : this.hold.target(i, support.point), massShare, input, tuning, dt)
      s.rotation -= this.spin[i]! * dt
    }
    this.afterGrip(dt)

    // Walls last, once every wheel has pushed: they must leave no approach speed to creep on.
    for (let i = 0; i < wheels.length; i++) {
      const wall = hits[i]?.wall
      if (!wall) continue
      const mount = toWorld(cp, cq, wheels[i]!.mount)
      const hub = add(mount, scale(this.droopOf(i, cq), hits[i]!.length))
      this.stopAtWall(wall, hub, wheelAxis(cq, wheelStates[i]!.steer), up, massShare, dt)
    }
    // Then any face the sweeps missed (beside the tire, or too tall for them): the tire stays out of it.
    for (let i = 0; i < wheels.length; i++) {
      if (!this.guarded[i]) continue
      const hub = add(toWorld(cp, cq, wheels[i]!.mount), scale(this.droopOf(i, cq), wheelStates[i]!.suspensionLength))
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
    // The solid wheels where the suspension left the hubs (chassis space: down the droop from the mounts).
    for (let i = 0; i < wheels.length; i++) this.solidWheels.place(i, this.hubLocal(i, this.hubAt), wheelStates[i]!.steer)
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
    this.resetDrive()
    this.hold.reset()
  }

  hubPosition(i: number, out: Vec3): Vec3 {
    return Object.assign(out, toWorld(this.chassis.translation(), this.chassis.rotation(), this.hubLocal(i, this.hubAt)))
  }

  dispose(): void {
    // Besides the bodies, which React owns: the solid wheels.
    this.solidWheels.dispose()
  }
}
