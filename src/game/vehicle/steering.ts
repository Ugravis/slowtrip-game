import type { VehicleSpec, WheelSpec } from './vehicleConfig'

/**
 * Rear steering locks above this speed (m/s, about 30 km/h), as on real trucks:
 * counter-steering the rear at speed makes the vehicle twitchy.
 */
export const REAR_STEER_LOCK_SPEED = 8.3
/** Rear steering engages or centers over this time constant, in seconds. */
const REAR_STEER_TAU = 0.4
/** Keeps the inner wheel's angle finite on a radius tighter than half the track. */
const MIN_LEVER = 0.2

/**
 * Turning-center line (chassis Z) with fixed rear axles: the middle of the
 * non-steered axles, where a rigid bogie pivots. Falls back to the rearmost axle.
 */
export const fixedTurnCenter = (spec: Pick<VehicleSpec, 'axles'>): number => {
  const fixed = spec.axles.filter((a) => a.steer === 0)
  if (fixed.length === 0) return Math.max(...spec.axles.map((a) => a.z))
  return fixed.reduce((sum, a) => sum + a.z, 0) / fixed.length
}

/**
 * Ackermann angle of one wheel, in radians (positive turns right).
 * Every wheel's heading is perpendicular to the line joining it to a single
 * turning center, so no tire scrubs sideways. `curvature` is 1 / radius at the
 * chassis centerline (positive turning right), `center` the turning-center line
 * (chassis Z), `x` / `z` the wheel position (x right, z forward negative).
 * Ahead of the center a wheel steers into the turn, behind it against.
 */
export const ackermannAngle = (curvature: number, center: number, x: number, z: number): number => {
  if (curvature === 0) return 0
  const radius = 1 / curvature
  // Lever from the wheel to the center, signed like the radius.
  const lever = radius - x
  const safe = Math.abs(lever) < MIN_LEVER ? Math.sign(radius) * MIN_LEVER : lever
  return Math.atan((center - z) / safe)
}

/** Centerline curvature that gives the lead axle the angle `leadAngle`. */
export const curvatureFor = (leadAngle: number, center: number, leadZ: number): number => {
  const lever = center - leadZ
  return lever > 1e-3 ? Math.tan(leadAngle) / lever : 0
}

/**
 * Per-vehicle steering geometry. The driver's command is the lead axle's angle;
 * every other steered wheel takes the angle that shares its turning center:
 * - the second front axle turns less, the inner wheel more than the outer;
 * - with rear steering engaged (vehicles with `rearSteerCenter`), the center
 *   moves forward and the axles flagged `rearSteer` turn the other way, the
 *   rearmost the most: a tighter turn, with the bogie tracking the front.
 */
export class Steering {
  /** Wheel angles for this step, in radians, positive right (follows `wheels`). */
  readonly angles: number[]
  /** Lead axle's angle as of the last step, in radians, positive right: the steering wheel follows it. */
  lead = 0
  /** Rear steering engagement, 0 centered to 1 fully engaged (HUD). */
  engagement = 0
  readonly hasRearSteer: boolean
  private readonly fixedCenter: number
  private readonly rearCenter: number
  private readonly leadZ: number
  private readonly x: number[]
  private readonly z: number[]
  private readonly front: boolean[]
  private readonly rear: boolean[]

  constructor(spec: VehicleSpec, wheels: readonly WheelSpec[]) {
    this.angles = wheels.map(() => 0)
    this.fixedCenter = fixedTurnCenter(spec)
    this.hasRearSteer = spec.rearSteerCenter !== undefined && spec.axles.some((a) => a.rearSteer)
    this.rearCenter = spec.rearSteerCenter ?? this.fixedCenter
    const steered = spec.axles.filter((a) => a.steer > 0)
    this.leadZ = steered.length > 0 ? Math.min(...steered.map((a) => a.z)) : this.fixedCenter
    const halfTrack = spec.track / 2
    this.x = wheels.map((w) => w.side * halfTrack)
    this.z = wheels.map((w) => spec.axles[w.axle]!.z)
    this.front = wheels.map((w) => w.steer > 0)
    this.rear = wheels.map((w) => spec.axles[w.axle]!.rearSteer === true)
  }

  /** Sets `angles` for the lead angle `lead` (the drive command's steer). */
  update(lead: number, rearSteer: boolean, forwardSpeed: number, dt: number): void {
    this.lead = lead
    const want = this.hasRearSteer && rearSteer && Math.abs(forwardSpeed) < REAR_STEER_LOCK_SPEED ? 1 : 0
    this.engagement += (want - this.engagement) * (1 - Math.exp(-dt / REAR_STEER_TAU))
    if (this.engagement < 1e-3) this.engagement = 0
    const e = this.engagement
    // Both geometries are exact; blending them only while the rear engages or centers.
    const kFixed = curvatureFor(lead, this.fixedCenter, this.leadZ)
    const kRear = e > 0 ? curvatureFor(lead, this.rearCenter, this.leadZ) : 0
    for (let i = 0; i < this.angles.length; i++) {
      let a = 0
      if (this.front[i]) {
        a = ackermannAngle(kFixed, this.fixedCenter, this.x[i]!, this.z[i]!)
        if (e > 0) a += (ackermannAngle(kRear, this.rearCenter, this.x[i]!, this.z[i]!) - a) * e
      } else if (this.rear[i] && e > 0) {
        a = ackermannAngle(kRear, this.rearCenter, this.x[i]!, this.z[i]!) * e
      }
      this.angles[i] = a
    }
  }

  reset(): void {
    this.engagement = 0
    this.lead = 0
    this.angles.fill(0)
  }
}
