import type { RigidBody } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import type { DriveInput } from './driveLogic'
import type { DriveLimit, DrivetrainState } from './drivetrain'
import type { GearboxSpec } from './gearbox'
import type { HitchLoad } from './payload'
import type { Steering } from './steering'
import type { VehicleSpec, VehicleTuning, WheelSpec } from './vehicleConfig'

export interface WheelState {
  /** Current spring length, in meters. */
  suspensionLength: number
  /** Position within the travel: 0 full droop, 0.5 rest, 1 full bump. */
  travel: number
  /** Vertical load on the tire, in N. */
  load: number
  inContact: boolean
  /** Accumulated spin around the axle, in radians (negative rolls forward). */
  rotation: number
  /** Steering angle, in radians; positive turns right. */
  steer: number
  /** Tire squash at the contact, in meters (0 airborne). */
  deflection: number
}

/**
 * What the HUD, fuel, sound and driveline views read of a vehicle's drive, stepped gearbox
 * (`Drivetrain`) or hydrostatic (`HydrostaticDrive`) alike.
 */
export interface PowertrainView {
  readonly lowRange: boolean
  /** Low range reduction in use (1 in high range). */
  readonly rangeRatio: number
  readonly diffLock: boolean
  /** Per wheel: receives drive. */
  readonly driven: readonly boolean[]
  /** Per wheel drive force as of the last step, in newtons. */
  readonly force: readonly number[]
  /** Engine load, 0..1, smoothed. */
  readonly load: number
  readonly limit: DriveLimit
  readonly effectiveState: Readonly<DrivetrainState>
  readonly gearbox: { readonly spec: GearboxSpec; readonly rpm: number; readonly throttle: number; readonly gear: number }
}

/** Common surface of every vehicle simulation, whatever its suspension. */
export interface VehicleSim {
  readonly spec: VehicleSpec
  readonly chassis: RigidBody
  /** Every rigid body of the vehicle, the chassis first. */
  readonly bodies: readonly RigidBody[]
  readonly wheels: WheelSpec[]
  readonly wheelStates: WheelState[]
  /** Left-minus-right wheel height angle per axle (front to back), in radians: positive left side up. */
  readonly articulation: number[]
  /** Driven wheels, gearbox range and diff lock as of the last step. */
  readonly drivetrain: PowertrainView
  /** Per-wheel Ackermann angles and rear steering engagement as of the last step. */
  readonly steering: Steering
  /** Actual tire pressure, in bar: follows the driver's target at the inflation rate. */
  readonly tirePressure: number
  /** Fastest approach of the body onto a bump stop in the last step, in m/s (0 when none bottomed out). */
  readonly bumpSpeed: number
  /** Fastest approach of a hard part (body, axle housing) onto the static world in the last step, in m/s. */
  readonly knockSpeed: number
  /** A wheel stood on something that moves (a carrier's deck) in the last step: the vehicle must not sleep. */
  readonly onMovingGround: boolean
  /** Per wheel, the moving body it stood on in the last step (null: the static world, or in the air). */
  readonly wheelGround: readonly (RigidBody | null)[]
  /** Load carried in the bay, in kg (see `setPayload`). */
  readonly payloadMass: number
  /**
   * Puts a load of `mass` kg centered at `center` (chassis space) in the bay: body mass, balance and
   * grip follow; the springs take back `leveling` of its extra sag (see `levelSprings`). `hitch`: what
   * a coupled trailer rests on the hitch, which the springs carry too.
   */
  setPayload(mass: number, center: Vec3, leveling: number, hitch?: HitchLoad): void
  /** Call once per fixed physics step, before the world steps. */
  step(input: DriveInput, tuning: VehicleTuning, dt: number): void
  /**
   * Call once per fixed physics step, right after the world steps: hard-part contact losses.
   * Returns the step's crash energy, in J/kg of the parts hit (body panels, axle housings), summed.
   */
  afterStep(): number
  applyTuning(tuning: VehicleTuning): void
  /** Wheel `i`'s hub center in the world, as of the last step, written into `out`. */
  hubPosition(i: number, out: Vec3): Vec3
  /** Chassis velocity along its forward axis, in m/s (negative when reversing). */
  forwardSpeed(): number
  /** Teleports the vehicle upright, facing `yaw` (0 = -Z), at rest. */
  resetPose(position: Vec3, yaw: number): void
  dispose(): void
}

export const createWheelStates = (count: number, restLength: number): WheelState[] =>
  Array.from({ length: count }, () => ({
    suspensionLength: restLength,
    travel: 0.5,
    load: 0,
    inContact: false,
    rotation: 0,
    steer: 0,
    deflection: 0,
  }))
