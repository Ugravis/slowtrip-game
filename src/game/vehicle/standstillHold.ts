import type { Vec3 } from '@/game/core/math'

/** Speed under which a vehicle without throttle counts as stopped, in m/s. */
const STOP_SPEED = 0.05
/** How fast a creeping contact is pulled back onto its anchor, per second. */
const HOLD_RATE = 4
/** A contact this far from its anchor has really slid: re-anchor where it is, in meters. */
const SLIP_RESET = 0.25

/**
 * Static friction for the velocity-level grip model: the grip cancels sliding
 * speed every step, but nothing pulls a contact back, so solver noise (joints,
 * rounding) adds up to a slow creep. While stopped, each contact is anchored
 * where it rests and the grip aims at the speed that returns it there. The
 * friction circle still caps it: a vehicle pushed hard enough slides.
 */
export class StandstillHold {
  private readonly anchors: (Vec3 | null)[]
  private holding = false

  constructor(wheelCount: number) {
    this.anchors = Array.from({ length: wheelCount }, () => null)
  }

  /** Call once per step before the wheels: holding while parked, or stopped without throttle. */
  update(speed: number, throttle: boolean, handbrake: boolean): void {
    const holding = !throttle && (handbrake || Math.abs(speed) < (this.holding ? 2 * STOP_SPEED : STOP_SPEED))
    if (!holding) this.anchors.fill(null)
    this.holding = holding
  }

  /** Target contact velocity (world space) for wheel `i` touching at `point`; null when free. */
  target(i: number, point: Vec3): Vec3 | null {
    if (!this.holding) return null
    const a = this.anchors[i]
    if (!a || Math.hypot(point.x - a.x, point.y - a.y, point.z - a.z) > SLIP_RESET) {
      this.anchors[i] = { ...point }
      return null
    }
    return { x: (a.x - point.x) * HOLD_RATE, y: (a.y - point.y) * HOLD_RATE, z: (a.z - point.z) * HOLD_RATE }
  }

  /** The wheel left the ground: forget its anchor. */
  release(i: number): void {
    this.anchors[i] = null
  }

  reset(): void {
    this.anchors.fill(null)
    this.holding = false
  }
}
