import type { HingeX } from './hinge'

/**
 * A gate hung from hinges along its top edge (`hinge`, in the bed's frame), swinging out back as the bed tips.
 * Its latch holds it shut while the bed is down (`latchAngle` or less) and lets go as the bed lifts off: no
 * control. Free, it hangs plumb under gravity, from shut (against the bed) to `maxOpen` radians.
 */
export interface TailgateSpec {
  /** The gate's volume, an index into the vehicle's `body`. */
  body: number
  hinge: HingeX
  maxOpen: number
  latchAngle: number
}

/** Hinge friction, 1/s: a few swings before it settles. */
const DAMPING = 2
/** Speed kept off a stop, bouncing back. */
const BOUNCE = 0.2
/** Gate within this of shut, bed down: the latch catches it. */
const CATCH = 0.03
const G = 9.81

/** The gate's swing, a damped pendulum about its hinge (a flat plate: center of percussion at 2/3 of its length). */
export class Tailgate {
  /** Opening, radians: 0 shut, positive the bottom out back. */
  angle = 0
  rate = 0
  latched = true
  private readonly omega2: number

  /** `length`: hinge to bottom edge, m. */
  constructor(
    readonly spec: TailgateSpec,
    length: number,
  ) {
    this.omega2 = (1.5 * G) / Math.max(0.1, length)
  }

  /**
   * Call once per step, after the bed's. `gy`, `gz`: gravity's direction in the bed's carrier frame (unit,
   * chassis space): (−1, 0) on level ground.
   */
  step(bedAngle: number, gy: number, gz: number, dt: number): void {
    const { maxOpen, latchAngle } = this.spec
    if (this.latched) {
      if (bedAngle <= latchAngle) return
      this.latched = false
    }
    // Plumb: the gate's tilt about X (bed angle less opening) points it along gravity.
    const plumb = bedAngle - Math.atan2(-gz, -gy)
    const pull = this.omega2 * Math.hypot(gy, gz) * Math.sin(plumb - this.angle)
    this.rate += (pull - DAMPING * this.rate) * dt
    this.angle += this.rate * dt
    if (this.angle < 0) {
      this.angle = 0
      if (this.rate < 0) this.rate *= -BOUNCE
    } else if (this.angle > maxOpen) {
      this.angle = maxOpen
      if (this.rate > 0) this.rate *= -BOUNCE
    }
    if (bedAngle <= latchAngle && this.angle <= CATCH) {
      this.latched = true
      this.angle = 0
      this.rate = 0
    }
  }

  reset(): void {
    this.angle = 0
    this.rate = 0
    this.latched = true
  }
}
