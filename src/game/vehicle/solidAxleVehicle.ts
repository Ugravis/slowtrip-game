import type { ImpulseJoint, JointData, RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import { clamp, rotateByQuat, type Vec3 } from '@/game/core/math'
import { dot, relativeRoll, rotate, rotateForward, toWorld, yawQuat, type Quat } from './attitude'
import { computeDrive, type DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN, Drivetrain } from './drivetrain'
import { Steering } from './steering'
import { factorySpringScales, edgeRebound, springAccel, tireLoad, travelRatio } from './suspension'
import { add, applyGrip, guardTire, pointMass, scale, sub } from './tireContact'
import { StandstillHold } from './standstillHold'
import { NOMINAL_PRESSURE, approachPressure, tireEffect, type TireEffect } from './tirePressure'
import { createWheelStates, type VehicleSim, type WheelState } from './types'
import {
  axleRestOffset,
  boxInertia,
  buildWheelSpecs,
  totalMass,
  type SolidAxleSpec,
  type VehicleTuning,
  type WheelSpec,
} from './vehicleConfig'
import { ImpactAbsorber } from './impactAbsorber'
import { WheelColliders } from './wheelColliders'
import { assistRoll } from './rollAssist'
import { applyChassisMass, chassisMass, levelSprings, NO_HITCH_LOAD, withPointLoad, type HitchLoad } from './payload'
import { WheelProbe, onPlane, wheelAxis, wheelPlaneContact, type WheelProbeApi } from './wheelProbe'

/** The Rapier classes this module instantiates, injected so it never initializes the WASM itself. */
export interface RapierApi extends WheelProbeApi {
  JointData: typeof JointData
}

/**
 * Axle ↔ chassis joint: locked-axes mask leaving heave and roll free. With axis +X the joint
 * frame is turned 90° around X (joint Z = chassis Y, joint Y = chassis Z), so the free axes are
 * joint LinZ (heave) and AngY (roll): lock LinX | LinY | AngX | AngZ. Pinned by vehicleSim.test.ts.
 */
const LOCKED_AXES = 1 | 2 | 8 | 32
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }
const ZERO = { x: 0, y: 0, z: 0 }

/** A tire's impulse on its axle, held until every wheel has read its speed. */
interface TirePush {
  axle: RigidBody
  push: Vec3
  point: Vec3
}
const UP = { x: 0, y: 1, z: 0 }
const DOWN = { x: 0, y: -1, z: 0 }
/**
 * The wheel sweep starts this far above the hub (in wheel radii): clear of any edge the tire can
 * meet, which the sweep would otherwise start inside of.
 */
const PROBE_LIFT = 2
/** Extra sweep below the tire, so contact is found a bit before touching. */
const PROBE_REACH = 0.1
/** Tire squash where the rim bottoms out: past it the contact is rigid. */
const MAX_SQUASH = 0.15
/** Tire overlap with an obstacle the guard tolerates: the squash the edge springs work with (m). */
const GUARD_SLACK = 0.08
/** Contacts steeper than this (cosine to the axle up axis) also look for the ground under the hub. */
const STEEP_COS = 0.7

interface TireContact {
  point: Vec3
  normal: Vec3
  squash: number
}
const AIR_SPIN_DECAY = 0.98

/**
 * Solid axles (two or more), each a rigid body jointed to the chassis (heave +
 * roll free), held by two coil-overs. Tires are wheel sweeps around the hubs
 * (see WheelProbe), with a spring-damper load along the contact normal and the
 * shared grip model (see `applyGrip`).
 */
export class SolidAxleVehicle implements VehicleSim {
  readonly wheels: WheelSpec[]
  /** The wheels as solid cylinders against other bodies (see `WheelColliders`), on the chassis. */
  private readonly solidWheels: WheelColliders
  private readonly hubAt: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly inverse = { x: 0, y: 0, z: 0, w: 1 }
  readonly wheelStates: WheelState[]
  readonly articulation: number[]
  private readonly joints: ImpulseJoint[]
  private readonly probe: WheelProbe
  private readonly spin: number[]
  /** This step's coil-over impulses, applied once every rate is read (see `step`). */
  private readonly springImpulses: { impulse: number; mount: Vec3; seat: Vec3 }[]
  private readonly tirePushes: TirePush[] = []
  private readonly hold: StandstillHold
  private readonly impacts: ImpactAbsorber[]
  private steer = 0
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
  private tuning: VehicleTuning
  readonly bodies: readonly RigidBody[]
  /** Spring rate of each axle relative to the tuning's (see `factorySpringScales`); the load re-levels it (see `levelSprings`). */
  private readonly springScale: number[]

  constructor(
    private readonly world: World,
    rapier: RapierApi,
    readonly chassis: RigidBody,
    readonly axles: RigidBody[],
    readonly spec: SolidAxleSpec,
    tuning: VehicleTuning,
  ) {
    this.tuning = tuning
    this.bodies = [chassis, ...axles]
    this.rollMass = spec.mass
    this.groundY = axleRestOffset(spec, tuning, 0).y - spec.wheelRadius
    this.rollHeight = spec.centerOfMass.y - this.groundY
    this.springScale = factorySpringScales(spec)
    chassis.setAdditionalMassProperties(spec.mass, spec.centerOfMass, boxInertia(spec), IDENTITY, true)
    // Rapier applies additional mass at the next world step: the first spring impulses would hit
    // near-massless bodies and blow the vehicle apart. Apply it now.
    chassis.recomputeMassPropertiesFromColliders()
    // Mass mostly at the ends (wheels, brakes, hubs). Roll inertia also bounds the tire springs'
    // stability: too low and the explicit tire damping makes the axle shake at the step rate.
    const halfTrack = spec.track / 2
    const beam = spec.axleMass * halfTrack * halfTrack * 0.5
    const axleInertia = { x: spec.axleMass * 0.1, y: beam, z: beam }
    this.joints = axles.map((axle, i) => {
      axle.setAdditionalMassProperties(spec.axleMass, ZERO, axleInertia, IDENTITY, true)
      axle.recomputeMassPropertiesFromColliders()
      const anchor = axleRestOffset(spec, tuning, i)
      const data = rapier.JointData.generic(anchor, ZERO, { x: 1, y: 0, z: 0 }, LOCKED_AXES)
      return world.createImpulseJoint(data, chassis, axle, true)
    })
    this.probe = new WheelProbe(world, rapier, spec.wheelRadius, spec.wheelWidth)
    this.wheels = buildWheelSpecs(spec)
    this.solidWheels = new WheelColliders(world, rapier, chassis, this.wheels.length, spec.wheelRadius, spec.wheelWidth)
    this.articulation = spec.axles.map(() => 0)
    this.wheelStates = createWheelStates(this.wheels.length, tuning.restLength)
    this.spin = this.wheels.map(() => 0)
    this.springImpulses = this.wheels.map(() => ({ impulse: 0, mount: ZERO, seat: ZERO }))
    this.hold = new StandstillHold(this.wheels.length)
    this.drivetrain = new Drivetrain(this.wheels, this.spec.axles.length, this.spec.gearbox, totalMass(this.spec), this.spec.driveline)
    this.steering = new Steering(this.spec, this.wheels)
    // Body panels crumple on crashes; the steel axle housings are only made inelastic.
    this.impacts = [new ImpactAbsorber(chassis, true), ...axles.map((a) => new ImpactAbsorber(a, false, chassis))]
  }

  applyTuning(t: VehicleTuning): void {
    this.tuning = t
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
    this.tuning = tuning
    const { spec, chassis, wheels, wheelStates } = this
    const drive = input.drivetrain ?? DEFAULT_DRIVETRAIN
    const speed = this.forwardSpeed()
    this.drivetrain.update(drive, input.throttle, speed, tuning, dt, input.engineOn !== false)
    const cmd = computeDrive(input, speed, this.steer, tuning, dt, wheels.length, this.drivetrain.gearbox.traction)
    this.drivetrain.split(cmd.engineForce, wheelStates, tuning, dt, rotateForward(chassis.rotation()).y)
    const wheelForce = this.drivetrain.force
    this.steer = cmd.steer
    this.steering.update(cmd.steer, input.rearSteer ?? false, speed, dt)
    this.hold.update(this.forwardSpeed(), cmd.engineForce !== 0, input.handbrake)

    const cp = chassis.translation()
    const cq = chassis.rotation()
    const up = rotate(cq, UP)
    this.applyAntiRoll(cq, tuning.antiRoll * this.rollMass * dt)

    // Coil-overs: equal and opposite impulses on chassis and axle, along the chassis up axis. Every
    // rate is read before any impulse lands: applied as they come, each spring would see the body
    // already moved by the ones before it, a damping bias that leans the body to one side.
    const springs = this.springImpulses
    const pushes = this.tirePushes
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const axle = this.axles[w.axle]!
      const mount = toWorld(cp, cq, { x: w.side * spec.springSpacing, y: spec.springTopY, z: spec.axles[w.axle]!.z })
      const seat = toWorld(axle.translation(), axle.rotation(), { x: w.side * spec.springSpacing, y: spec.seatY, z: 0 })
      const length = dot(sub(mount, seat), up)
      const rate = dot(sub(chassis.velocityAtPoint(mount as Vector), axle.velocityAtPoint(seat as Vector)), up)
      // Explicit damping on the light axle (bump stops especially) must not overshoot: cap it to what
      // cancels the relative speed, with the axle as the reduced mass.
      const sprung = spec.mass * this.springScale[w.axle]! * dt
      const elastic = springAccel(length, 0, tuning, false, rate) * sprung
      const maxDamping = Math.abs(rate) * spec.axleMass * 0.5
      const impulse = elastic + clamp(springAccel(length, rate, tuning, true) * sprung - elastic, -maxDamping, maxDamping)
      const spring = springs[i]!
      spring.impulse = impulse
      spring.mount = mount
      spring.seat = seat
      // Closing onto the bump stop: the body slams the axle.
      if (length < tuning.restLength - tuning.maxTravel) this.bumpSpeed = Math.max(this.bumpSpeed, -rate)
      const s = wheelStates[i]!
      s.suspensionLength = length
      s.travel = travelRatio(length, tuning)
    }
    for (let i = 0; i < wheels.length; i++) {
      const { impulse, mount, seat } = springs[i]!
      chassis.applyImpulseAtPoint(scale(up, impulse), mount, true)
      this.axles[wheels[i]!.axle]!.applyImpulseAtPoint(scale(up, -impulse), seat, true)
    }

    const massShare = (totalMass(spec) + this.payloadMass) / wheels.length
    const r = spec.wheelRadius
    this.tirePressure = approachPressure(this.tirePressure, input.tirePressure ?? NOMINAL_PRESSURE, dt)
    const tire = tireEffect(this.tirePressure)
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const s = wheelStates[i]!
      const axle = this.axles[w.axle]!
      const aq = axle.rotation()
      const hub = toWorld(axle.translation(), aq, w.mount)
      const down = rotate(aq, DOWN)
      s.steer = this.steering.angles[i]!

      const lift = PROBE_LIFT * r
      const axleUp = scale(down, -1)
      const sweep = this.probe.cast(add(hub, scale(axleUp, lift)), down, lift + PROBE_REACH, aq, s.steer, chassis)
      const floorHit = this.probe.floor(hub, down, r + PROBE_REACH, chassis)
      // The sweep's own contact is approximate: when it only found the ground under the hub, that
      // ground's plane gives the exact squash and normal (no sideways push, no creep at rest).
      const onFloor = sweep && floorHit && onPlane(sweep.point, floorHit)
      const edge = sweep && !onFloor ? this.squash(hub, sweep.point, wheelAxis(aq, s.steer), axleUp, r) : null
      // An edge met head-on carries little weight: the ground under the hub still does.
      const height = floorHit ? dot(sub(hub, floorHit.point), floorHit.normal) : r
      const floor =
        floorHit && height < r && (!edge || dot(edge.normal, axleUp) < STEEP_COS)
          ? { point: floorHit.point, normal: floorHit.normal, squash: r - height }
          : null

      let load = 0
      let main: TireContact | null = null
      for (const c of [edge, floor]) {
        if (!c) continue
        const l = this.pushTire(axle, c, c === edge, spec, tire, dt, pushes)
        if (l > load) {
          load = l
          main = c
        }
      }
      if (!main) {
        s.inContact = false
        s.load = 0
        s.deflection = 0
        this.hold.release(i)
        this.spin[i]! *= AIR_SPIN_DECAY
        s.rotation -= this.spin[i]! * dt
        continue
      }

      // On a moving deck the tire grips relative to it, and no world anchor holds it still.
      const groundBody = (main === floor ? floorHit?.body : sweep?.body) ?? null
      const ground = groundBody?.velocityAtPoint(main.point as Vector) ?? null
      if (ground) this.onMovingGround = true
      this.wheelGround[i] = groundBody
      // Grip goes straight to the chassis: axle fore/aft and lateral motion is locked to it, and
      // pushing the light axle would leave the joint solver to relay an impulse sized for the whole
      // vehicle, which it does poorly (lateral drift, 20 Hz oscillation).
      const vLong = applyGrip(
        chassis,
        {
          point: main.point,
          normal: main.normal,
          carrier: aq,
          steer: s.steer,
          load,
          driveForce: wheelForce[i]!,
          brake: wheelForce[i] !== 0 ? 0 : cmd.brake,
          hold: ground ? null : this.hold.target(i, main.point),
          ground,
          tire,
        },
        massShare,
        tuning,
        dt,
      )

      s.inContact = true
      s.load = load
      s.deflection = Math.min(main.squash, MAX_SQUASH)
      // Locked by the parking brake, otherwise rolling with the ground (radius shortened by the squash).
      this.spin[i] = input.handbrake ? 0 : vLong / (r - s.deflection)
      s.rotation -= this.spin[i]! * dt
    }
    // Tire pushes land together, like the springs': applied as they come, the second wheel of an
    // axle would damp against the speed the first one gave it, and the axle would sit tilted.
    for (const p of pushes) p.axle.applyImpulseAtPoint(p.push, p.point, true)
    pushes.length = 0

    // Last, once every wheel has pushed: no tire sinks into a face the sweeps missed or could not hold.
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const axle = this.axles[w.axle]!
      const aq = axle.rotation()
      const hub = toWorld(axle.translation(), aq, w.mount)
      const overlap = this.probe.overlap(hub, aq, wheelStates[i]!.steer, chassis)
      if (overlap) guardTire(chassis, overlap, hub, r, rotate(aq, UP), GUARD_SLACK, dt)
    }

    this.axles.forEach((a, i) => (this.articulation[i] = -relativeRoll(cq, a.rotation())))
    if (tuning.rollAssist) assistRoll(chassis, tuning.rollAssist, dt, this.rollMass, this.rollHeight)
    // The solid wheels at the hubs, carried by the chassis (its own colliders never touch them).
    const at = chassis.translation()
    const inv = this.inverse
    const q = chassis.rotation()
    inv.x = -q.x
    inv.y = -q.y
    inv.z = -q.z
    inv.w = q.w
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const axle = this.axles[w.axle]!
      const hub = toWorld(axle.translation(), axle.rotation(), w.mount)
      this.hubAt.x = hub.x - at.x
      this.hubAt.y = hub.y - at.y
      this.hubAt.z = hub.z - at.z
      this.solidWheels.place(i, rotateByQuat(inv, this.hubAt, this.hubAt), wheelStates[i]!.steer)
    }
    for (const impacts of this.impacts) impacts.capture(this.world, dt)
  }

  afterStep(): number {
    let energy = 0
    this.knockSpeed = 0
    for (const impacts of this.impacts) {
      impacts.apply(this.world)
      energy += impacts.crashEnergy
      this.knockSpeed = Math.max(this.knockSpeed, impacts.knockSpeed)
    }
    return energy
  }

  resetPose(position: Vec3, yaw: number): void {
    const q = yawQuat(yaw)
    const place = (body: RigidBody, p: Vec3): void => {
      body.setTranslation(p, true)
      body.setRotation(q, true)
      body.setLinvel(ZERO, true)
      body.setAngvel(ZERO, true)
    }
    place(this.chassis, position)
    this.axles.forEach((axle, i) => place(axle, toWorld(position, q, axleRestOffset(this.spec, this.tuning, i))))
    this.steer = 0
    this.steering.reset()
    this.hold.reset()
  }

  /**
   * Anti-roll bar: torsion spring between each axle and the chassis around the chassis roll
   * axis. Adds roll stiffness without stiffening heave or pitch. `impulsePerRad` = 0: disconnected.
   */
  private applyAntiRoll(cq: Quat, impulsePerRad: number): void {
    if (impulsePerRad === 0) return
    const rollAxis = rotate(cq, { x: 0, y: 0, z: 1 })
    for (const axle of this.axles) {
      const torque = scale(rollAxis, -relativeRoll(cq, axle.rotation()) * impulsePerRad)
      axle.applyTorqueImpulse(torque, true)
      this.chassis.applyTorqueImpulse(scale(torque, -1), true)
    }
  }

  /** Tire squash against a contact point: how far it reaches inside the tread circle. */
  private squash(hub: Vec3, point: Vec3, axis: Vec3, up: Vec3, r: number): TireContact | null {
    const c = wheelPlaneContact(hub, point, axis, up)
    return c.distance < r ? { point: c.point, normal: c.normal, squash: r - c.distance } : null
  }

  /**
   * Tire spring-damper on the axle, along the contact normal; softer when deflated. Returns the load, in N.
   * `edge`: a rock edge met by the tread. Its push across the axle's up axis is mostly spent once the
   * body moves off it (`edgeRebound`), instead of throwing the vehicle back off an edge it cannot climb.
   * Judged on the chassis: the light axle's own jitter would ratchet the tire into the face.
   */
  private pushTire(axle: RigidBody, c: TireContact, edge: boolean, spec: SolidAxleSpec, tire: TireEffect, dt: number, pushes: TirePush[]): number {
    const vn = dot(axle.velocityAtPoint(c.point as Vector), c.normal)
    // Damping follows √stiffness: the same damping ratio at every pressure.
    const load = tireLoad(Math.min(c.squash, MAX_SQUASH), vn, spec.tireStiffness * tire.stiffness, spec.tireDamping * Math.sqrt(tire.stiffness))
    // Bottomed out: stop the approach without springing back (no launch off tall edges). The axle
    // rolls about its middle, so a wheel end opposes far less than the axle mass: an impulse sized
    // on that mass threw the wheel back up past the bump stops.
    const rim = c.squash > MAX_SQUASH ? Math.max(0, -vn) * pointMass(axle, c.point, c.normal) : 0
    let push = scale(c.normal, load * dt + rim)
    if (edge) {
      const up = rotate(axle.rotation(), UP)
      const lift = scale(up, dot(push, up))
      const opening = dot(this.chassis.velocityAtPoint(c.point as Vector), c.normal)
      push = add(lift, scale(sub(push, lift), edgeRebound(opening)))
    }
    pushes.push({ axle, push, point: c.point })
    return load
  }

  hubPosition(i: number, out: Vec3): Vec3 {
    const w = this.wheels[i]!
    const axle = this.axles[w.axle]!
    return Object.assign(out, toWorld(axle.translation(), axle.rotation(), w.mount))
  }

  dispose(): void {
    for (const j of this.joints) this.world.removeImpulseJoint(j, true)
    this.solidWheels.dispose()
  }
}
