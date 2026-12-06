import type { Vec3 } from '@/game/core/math'
import type { BodyVolume, TrackedSpec, VehicleSpec } from './vehicleConfig'
import type { TrackDrivePart } from './trackDriveLayout'

/** A slewing ring with its drive (see `TrackedSpec.swingRing`). */
export type SwingRing = NonNullable<TrackedSpec['swingRing']>

/** Heights within this of the ring's mid-plane count as on it (the hose bundle's split). */
const EPS = 1e-6

/** The vehicle's slewing ring, if its house turns. */
export const swingRingOf = (spec: VehicleSpec): SwingRing | null => (spec.kind === 'tracked' && spec.swingRing) || null

/** Whether a point at chassis height `y` rides on the house: over the ring's mid-plane. */
export const onHouse = (ring: SwingRing, y: number): boolean => y >= ring.y - EPS

/** Whether a body volume belongs to the house: its center over the ring's mid-plane. */
export const volumeOnHouse = (ring: SwingRing, v: BodyVolume): boolean => onHouse(ring, v.center.y)

/** Whether a drive part turns with the house: a box or a drum by its center, a rod when wholly over the mid-plane. */
export const partOnHouse = (ring: SwingRing, p: TrackDrivePart): boolean =>
  p.shape === 'rod' ? onHouse(ring, Math.min(p.from.y, p.to.y)) : onHouse(ring, p.center.y)

/** `p` (chassis space) swung `angle` about the chassis' Y axis, into `out`: where a point on the house is. */
export const swingPoint = (angle: number, p: Vec3, out: Vec3): Vec3 => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const x = p.x * cos + p.z * sin
  out.z = -p.x * sin + p.z * cos
  out.x = x
  out.y = p.y
  return out
}

/**
 * The house's swing about the chassis' Y axis. The swing motor ramps up to `ring.rate` at `ring.accel` (ease in);
 * slowing down or reversing, the swing brake takes it down at `ring.brake` (ease out): let go, the house stops short. `angle` in radians, positive
 * turning left seen from above (counterclockwise, three.js' +Y rotation), kept within ±π.
 */
export class Slew {
  angle = 0
  /** Swing rate, rad/s, same sign as `angle`. */
  rate = 0

  constructor(readonly ring: SwingRing) {}

  /**
   * Call once per step. `input`: -1 (swing right) to 1 (swing left); 0 lets the house coast to a stop.
   * `powered`: the engine drives the hydraulics; without it the house brakes to a stop.
   */
  step(input: number, powered: boolean, dt: number): void {
    const target = powered ? Math.max(-1, Math.min(1, input)) * this.ring.rate : 0
    // Speeding up in the same direction: the motor's ramp; else the brake's.
    const speedingUp = Math.abs(target) > Math.abs(this.rate) && target * this.rate >= 0
    const dv = (speedingUp ? this.ring.accel : this.ring.brake) * dt
    this.rate += Math.max(-dv, Math.min(dv, target - this.rate))
    this.angle += this.rate * dt
    if (this.angle > Math.PI) this.angle -= 2 * Math.PI
    else if (this.angle < -Math.PI) this.angle += 2 * Math.PI
  }

  /** Back facing ahead, at rest. */
  reset(): void {
    this.angle = 0
    this.rate = 0
  }
}
