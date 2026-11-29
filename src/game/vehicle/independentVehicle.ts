import type { Ray, RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { WHEEL_RAY_GROUPS } from '@/game/physics/groups'
import { dot, rotate, rotateForward, toWorld, yawQuat } from './attitude'
import { computeDrive, type DriveInput } from './driveLogic'
import { springAccel, travelRatio } from './suspension'
import { add, applyGrip, scale } from './tireContact'
import { createWheelStates, type VehicleSim, type WheelState } from './types'
import { boxInertia, buildWheelSpecs, type IndependentSpec, type VehicleTuning, type WheelSpec } from './vehicleConfig'

/** The Rapier classes this module instantiates, injected so it never initializes the WASM itself. */
export interface RayApi {
  Ray: typeof Ray
}

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }
const ZERO = { x: 0, y: 0, z: 0 }
const UP = { x: 0, y: 1, z: 0 }
const AIR_SPIN_DECAY = 0.98

/**
 * Independent suspension: per corner, a ray cast down from the body mount finds
 * the ground; a coil-over along that ray carries the body, and the tire grip
 * model (shared with the solid axle) drives, brakes and steers it.
 * Wheels have no mass of their own.
 */
export class IndependentVehicle implements VehicleSim {
  readonly wheels: WheelSpec[]
  readonly wheelStates: WheelState[]
  readonly articulation: [number, number] = [0, 0]
  private readonly ray: Ray
  private readonly spin: number[]
  private steer = 0

  constructor(
    private readonly world: World,
    rapier: RayApi,
    readonly chassis: RigidBody,
    readonly spec: IndependentSpec,
    tuning: VehicleTuning,
  ) {
    chassis.setAdditionalMassProperties(spec.mass, spec.centerOfMass, boxInertia(spec), IDENTITY, true)
    // Otherwise only applied at the next world step.
    chassis.recomputeMassPropertiesFromColliders()
    this.ray = new rapier.Ray({ ...ZERO }, { x: 0, y: -1, z: 0 })
    this.wheels = buildWheelSpecs(spec)
    this.wheelStates = createWheelStates(this.wheels.length, tuning.restLength)
    this.spin = this.wheels.map(() => 0)
  }

  applyTuning(): void {
    // Tuning is read every step.
  }

  forwardSpeed(): number {
    return dot(this.chassis.linvel(), rotateForward(this.chassis.rotation()))
  }

  step(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    const { spec, chassis, wheels, wheelStates } = this
    const cmd = computeDrive(input, this.forwardSpeed(), this.steer, tuning, dt)
    this.steer = cmd.steer
    const cp = chassis.translation()
    const cq = chassis.rotation()
    const up = rotate(cq, UP)
    const down = scale(up, -1)
    const r = spec.wheelRadius
    const longest = tuning.restLength + tuning.maxTravel
    const massShare = spec.mass / wheels.length

    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]!
      const s = wheelStates[i]!
      s.steer = w.steered ? cmd.steer : 0
      const mount = toWorld(cp, cq, w.mount)
      this.ray.origin = mount
      this.ray.dir = down
      const hit = this.world.castRayAndGetNormal(this.ray, longest + r, true, undefined, WHEEL_RAY_GROUPS, undefined, chassis)
      if (!hit) {
        s.inContact = false
        s.load = 0
        s.suspensionLength = longest
        s.travel = 0
        this.spin[i]! *= AIR_SPIN_DECAY
        s.rotation -= this.spin[i]! * dt
        continue
      }

      // Spring between the mount and the wheel center, along the suspension axis.
      const length = hit.timeOfImpact - r
      const rate = -dot(chassis.velocityAtPoint(mount as Vector), down)
      const load = Math.max(0, springAccel(length, rate, tuning)) * spec.mass
      chassis.applyImpulseAtPoint(scale(up, load * dt), mount, true)

      const driving = w.driven && cmd.engineForce !== 0
      const vLong = applyGrip(
        chassis,
        {
          point: add(mount, scale(down, hit.timeOfImpact)),
          normal: hit.normal,
          carrier: cq,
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
      s.suspensionLength = Math.max(length, tuning.restLength - tuning.maxTravel)
      s.travel = travelRatio(length, tuning)
      // Locked by the parking brake, otherwise rolling with the ground.
      this.spin[i] = input.handbrake ? 0 : vLong / r
      s.rotation -= this.spin[i]! * dt
    }

    // Hub height difference across each axle (hubs hang suspensionLength below the mounts).
    for (const axle of [0, 1] as const) {
      const left = wheelStates[axle * 2]!.suspensionLength
      const right = wheelStates[axle * 2 + 1]!.suspensionLength
      this.articulation[axle] = Math.atan2(right - left, spec.track)
    }
  }

  resetPose(position: Vec3, yaw: number): void {
    this.chassis.setTranslation(position, true)
    this.chassis.setRotation(yawQuat(yaw), true)
    this.chassis.setLinvel(ZERO, true)
    this.chassis.setAngvel(ZERO, true)
    this.steer = 0
  }

  dispose(): void {
    // Nothing registered in the world besides the bodies, which React owns.
  }
}
