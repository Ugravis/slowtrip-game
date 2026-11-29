import type { ImpulseJoint, JointData, Ray, RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { WHEEL_RAY_GROUPS } from '@/game/physics/groups'
import { dot, relativeRoll, rotate, rotateForward, toWorld, yawQuat, type Quat } from './attitude'
import { computeDrive, type DriveInput } from './driveLogic'
import { springAccel, tireLoad, travelRatio } from './suspension'
import { add, applyGrip, scale, sub } from './tireContact'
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

/** The Rapier classes this module instantiates, injected so it never initializes the WASM itself. */
export interface RapierApi {
  JointData: typeof JointData
  Ray: typeof Ray
}

/**
 * Axle ↔ chassis joint: locked-axes mask leaving heave and roll free. With axis +X the joint
 * frame is turned 90° around X (joint Z = chassis Y, joint Y = chassis Z), so the free axes are
 * joint LinZ (heave) and AngY (roll): lock LinX | LinY | AngX | AngZ. Pinned by vehicleSim.test.ts.
 */
const LOCKED_AXES = 1 | 2 | 8 | 32
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }
const ZERO = { x: 0, y: 0, z: 0 }
const UP = { x: 0, y: 1, z: 0 }
const DOWN = { x: 0, y: -1, z: 0 }
/** Extra ray length below the tire, so contact is found a bit before touching. */
const RAY_PROBE = 0.1
const AIR_SPIN_DECAY = 0.98

/**
 * Two solid axles, each a rigid body jointed to the chassis (heave + roll free),
 * held by two coil-overs. Tires are rays cast from the hubs, with a
 * spring-damper load and the shared grip model (see `applyGrip`).
 */
export class SolidAxleVehicle implements VehicleSim {
  readonly wheels: WheelSpec[]
  readonly wheelStates: WheelState[]
  readonly articulation: [number, number] = [0, 0]
  private readonly joints: ImpulseJoint[]
  private readonly ray: Ray
  private readonly spin: number[]
  private steer = 0
  private tuning: VehicleTuning

  constructor(
    private readonly world: World,
    rapier: RapierApi,
    readonly chassis: RigidBody,
    readonly axles: [RigidBody, RigidBody],
    readonly spec: SolidAxleSpec,
    tuning: VehicleTuning,
  ) {
    this.tuning = tuning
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
      const anchor = axleRestOffset(spec, tuning, i as 0 | 1)
      const data = rapier.JointData.generic(anchor, ZERO, { x: 1, y: 0, z: 0 }, LOCKED_AXES)
      return world.createImpulseJoint(data, chassis, axle, true)
    })
    this.ray = new rapier.Ray({ ...ZERO }, { ...DOWN })
    this.wheels = buildWheelSpecs(spec)
    this.wheelStates = createWheelStates(this.wheels.length, tuning.restLength)
    this.spin = this.wheels.map(() => 0)
  }

  applyTuning(t: VehicleTuning): void {
    this.tuning = t
  }

  forwardSpeed(): number {
    return dot(this.chassis.linvel(), rotateForward(this.chassis.rotation()))
  }

  step(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.tuning = tuning
    const { spec, chassis, wheels, wheelStates } = this
    const cmd = computeDrive(input, this.forwardSpeed(), this.steer, tuning, dt)
    this.steer = cmd.steer

    const cp = chassis.translation()
    const cq = chassis.rotation()
    const up = rotate(cq, UP)
    this.applyAntiRoll(cq, tuning.antiRoll * spec.mass * dt)

    // Coil-overs: equal and opposite impulses on chassis and axle, along the chassis up axis.
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const axle = this.axles[w.axle]
      const mount = toWorld(cp, cq, { x: w.side * spec.springSpacing, y: spec.springTopY, z: this.axleZ(w.axle) })
      const seat = toWorld(axle.translation(), axle.rotation(), { x: w.side * spec.springSpacing, y: spec.seatY, z: 0 })
      const length = dot(sub(mount, seat), up)
      const rate = dot(sub(chassis.velocityAtPoint(mount as Vector), axle.velocityAtPoint(seat as Vector)), up)
      const impulse = springAccel(length, rate, tuning) * spec.mass * dt
      chassis.applyImpulseAtPoint(scale(up, impulse), mount, true)
      axle.applyImpulseAtPoint(scale(up, -impulse), seat, true)
      const s = wheelStates[i]!
      s.suspensionLength = length
      s.travel = travelRatio(length, tuning)
    }

    const massShare = totalMass(spec) / wheels.length
    const r = spec.wheelRadius
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const s = wheelStates[i]!
      const axle = this.axles[w.axle]
      const aq = axle.rotation()
      const hub = toWorld(axle.translation(), aq, w.mount)
      const down = rotate(aq, DOWN)
      s.steer = w.steered ? cmd.steer : 0

      this.ray.origin = hub
      this.ray.dir = down
      const hit = this.world.castRayAndGetNormal(this.ray, r + RAY_PROBE, true, undefined, WHEEL_RAY_GROUPS, undefined, chassis)
      if (!hit || hit.timeOfImpact >= r) {
        s.inContact = false
        s.load = 0
        this.spin[i]! *= AIR_SPIN_DECAY
        s.rotation -= this.spin[i]! * dt
        continue
      }

      const contact = add(hub, scale(down, hit.timeOfImpact))
      // Tire squash carries the axle; grip goes straight to the chassis: axle fore/aft and lateral
      // motion is locked to it, and pushing the light axle would leave the joint solver to relay an
      // impulse sized for the whole vehicle, which it does poorly (lateral drift, 20 Hz oscillation).
      const load = tireLoad(r - hit.timeOfImpact, dot(axle.velocityAtPoint(contact as Vector), hit.normal), spec.tireStiffness, spec.tireDamping)
      axle.applyImpulseAtPoint(scale(hit.normal, load * dt), contact, true)
      const driving = w.driven && cmd.engineForce !== 0
      const vLong = applyGrip(
        chassis,
        {
          point: contact,
          normal: hit.normal,
          carrier: aq,
          steer: s.steer,
          load,
          driveForce: driving ? cmd.engineForce : 0,
          brake: driving ? 0 : cmd.brake,
        },
        massShare,
        tuning,
        dt,
      )

      s.inContact = true
      s.load = load
      // Locked by the parking brake, otherwise rolling with the ground.
      this.spin[i] = input.handbrake ? 0 : vLong / r
      s.rotation -= this.spin[i]! * dt
    }

    for (const a of [0, 1] as const) this.articulation[a] = -relativeRoll(cq, this.axles[a].rotation())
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
    this.axles.forEach((axle, i) => place(axle, toWorld(position, q, axleRestOffset(this.spec, this.tuning, i as 0 | 1))))
    this.steer = 0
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

  dispose(): void {
    for (const j of this.joints) this.world.removeImpulseJoint(j, true)
  }

  private axleZ(axle: 0 | 1): number {
    return axle === 0 ? -this.spec.wheelBase / 2 : this.spec.wheelBase / 2
  }
}
