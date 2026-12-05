import type { RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { rotateForward } from './attitude'
import { computeDrive, type DriveCommand, type DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN, Drivetrain } from './drivetrain'
import { Steering } from './steering'
import { SprungVehicle, type Support } from './sprungVehicle'
import { applyGrip } from './tireContact'
import { NOMINAL_PRESSURE, NOMINAL_TIRE, approachPressure, tireEffect, type TireEffect } from './tirePressure'
import { totalMass, type IndependentSpec, type VehicleTuning } from './vehicleConfig'
import type { WheelProbeApi } from './wheelProbe'

/**
 * Independent suspension: per corner, a coil-over carries the body (see `SprungVehicle`), and the tire
 * grip model (shared with the solid axle) drives, brakes and steers it.
 */
export class IndependentVehicle extends SprungVehicle<IndependentSpec> {
  readonly drivetrain: Drivetrain
  readonly steering: Steering
  tirePressure = NOMINAL_PRESSURE
  private steer = 0
  private tire: TireEffect = NOMINAL_TIRE
  private cmd: DriveCommand = { engineForce: 0, brake: 0, steer: 0 }

  constructor(world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: IndependentSpec, tuning: VehicleTuning) {
    super(world, rapier, chassis, spec, tuning)
    this.drivetrain = new Drivetrain(this.wheels, spec.axles.length, spec.gearbox, totalMass(spec), spec.driveline)
    this.steering = new Steering(spec, this.wheels)
  }

  protected massChanged(extra: number): void {
    this.drivetrain.setMass(totalMass(this.spec) + extra)
  }

  protected drive(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    const { chassis, wheels, wheelStates } = this
    const drive = input.drivetrain ?? DEFAULT_DRIVETRAIN
    const speed = this.forwardSpeed()
    this.drivetrain.update(drive, input.throttle, speed, tuning, dt, input.engineOn !== false)
    const cmd = computeDrive(input, speed, this.steer, tuning, dt, wheels.length, this.drivetrain.gearbox.traction)
    this.drivetrain.split(cmd.engineForce, wheelStates, tuning, dt, rotateForward(chassis.rotation()).y)
    this.cmd = cmd
    this.steer = cmd.steer
    this.steering.update(cmd.steer, input.rearSteer ?? false, speed, dt)
    this.hold.update(this.forwardSpeed(), cmd.engineForce !== 0 || input.freeRolling === true, input.handbrake)
    this.tirePressure = approachPressure(this.tirePressure, input.tirePressure ?? NOMINAL_PRESSURE, dt)
    this.tire = tireEffect(this.tirePressure)
    // The suspension is tuned on road tires: only the squash beyond theirs moves the hub (negative when harder).
    this.sink = this.tire.deflection - NOMINAL_TIRE.deflection
    for (let i = 0; i < wheels.length; i++) wheelStates[i]!.steer = this.steering.angles[i]!
  }

  protected grip(i: number, support: Support, ground: Vec3 | null, hold: Vec3 | null, massShare: number, input: DriveInput, tuning: VehicleTuning, dt: number): number {
    const wheelForce = this.drivetrain.force
    const vLong = applyGrip(
      this.chassis,
      {
        point: support.point,
        normal: support.normal,
        carrier: this.chassis.rotation(),
        steer: this.wheelStates[i]!.steer,
        load: support.load,
        driveForce: wheelForce[i]!,
        brake: wheelForce[i] !== 0 ? 0 : this.cmd.brake,
        hold,
        ground,
        tire: this.tire,
      },
      massShare,
      tuning,
      dt,
    )
    // Locked by the parking brake, otherwise rolling with the ground.
    // Rolling radius: the hub sits `sink` closer to the ground than on road tires.
    return input.handbrake ? 0 : vLong / (this.spec.wheelRadius - this.sink)
  }

  protected resetDrive(): void {
    this.steer = 0
    this.steering.reset()
  }
}
