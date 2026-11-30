import type { RigidBody } from '@dimforge/rapier3d-compat'

/**
 * Below these chassis speeds (m/s, rad/s) a parked vehicle counts as still. The linear one is
 * measured from the displacement: at rest the velocity read after a step keeps a little of the
 * gravity the suspension cancels before the next one.
 */
const STILL_SPEED = 0.05
const STILL_SPIN = 0.05
/** Still for this long, in seconds, a parked vehicle goes to sleep. */
const SETTLE_TIME = 1

const speed = (v: { x: number; y: number; z: number }): number => Math.hypot(v.x, v.y, v.z)

/**
 * Puts a vehicle nobody drives to sleep once it has settled: its rigid bodies stop being
 * integrated and its simulation is no longer stepped, so a parked fleet costs nearly nothing.
 * Rapier wakes the bodies when something touches them; the vehicle is then stepped again
 * until it settles anew. A vehicle that may not park is woken at once.
 */
export class Parking {
  private still = 0
  private readonly last = { x: Number.NaN, y: 0, z: 0 }

  /** `bodies`: the chassis first, then any body jointed to it (they sleep and wake as one island). */
  constructor(private readonly bodies: readonly RigidBody[]) {}

  get asleep(): boolean {
    return this.bodies[0]!.isSleeping()
  }

  /** Call once per physics step, before stepping the simulation; returns whether to step it. */
  update(canPark: boolean, dt: number): boolean {
    if (!canPark) {
      this.still = 0
      this.last.x = Number.NaN
      if (this.asleep) for (const b of this.bodies) b.wakeUp()
      return true
    }
    if (this.asleep) return false
    const chassis = this.bodies[0]!
    const p = chassis.translation()
    const moved = Math.hypot(p.x - this.last.x, p.y - this.last.y, p.z - this.last.z)
    this.last.x = p.x
    this.last.y = p.y
    this.last.z = p.z
    // NaN on the first call: not still yet.
    const moving = !(moved <= STILL_SPEED * dt) || speed(chassis.angvel()) > STILL_SPIN
    this.still = moving ? 0 : this.still + dt
    if (this.still < SETTLE_TIME) return true
    this.still = 0
    for (const b of this.bodies) {
      b.setLinvel(ZERO, false)
      b.setAngvel(ZERO, false)
      b.sleep()
    }
    return false
  }
}

const ZERO = { x: 0, y: 0, z: 0 }
