import type { Collider, Cuboid, Ray, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { WHEEL_QUERY_GROUPS } from '@/game/physics/groups'
import { dot, rotate, type Quat } from './attitude'
import type { WheelProbeApi } from './wheelProbe'

/** Most moving colliders a sweep passes through from its start (a load on a carrier's deck). */
const MAX_SKIPPED = 3
/** Largest correction of a sweep's stopping distance (Rapier stops up to ~2 cm early). */
const MAX_REFINE = 0.05
const DOWN = { x: 0, y: -1, z: 0 }

export interface BeltHit {
  /** Distance swept, in meters. */
  distance: number
  point: Vec3
  /** The ground's normal when the slab rests on the ground under its center (flat); null on an obstacle. */
  normal: Vec3 | null
  /** The ground's body when it can move (a carrier's deck); null on the static world. */
  body: RigidBody | null
}

const movingBody = (collider: { parent(): RigidBody | null }): RigidBody | null => {
  const b = collider.parent()
  return b && !b.isFixed() ? b : null
}

/**
 * Sweeps a stretch of belt, a thin slab (`halfWidth` across, `halfLength` along, `halfThickness`
 * thick), down along the suspension axis: it finds the highest ground anywhere under that stretch, so
 * a log between two road wheels lifts the belt over it instead of slipping between them.
 */
export class BeltProbe {
  private readonly shape: Cuboid
  private readonly ray: Ray
  private readonly skipped: Collider[] = []
  private readonly notSkipped = (c: Collider): boolean => !this.skipped.includes(c)

  constructor(
    private readonly world: World,
    rapier: WheelProbeApi,
    halfWidth: number,
    readonly halfThickness: number,
    readonly halfLength: number,
  ) {
    this.shape = new rapier.Cuboid(halfWidth, halfThickness, halfLength)
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  }

  /** Casts the slab from `start` (its center), turned by `rot`, along unit `dir` over `maxDistance`. */
  cast(start: Vec3, rot: Quat, dir: Vec3, maxDistance: number, exclude: RigidBody): BeltHit | null {
    let hit = this.world.castShape(start, rot, dir, this.shape, 0, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude)
    this.skipped.length = 0
    // Started inside something that moves (a load riding above on a carrier's deck): swept again past it.
    while (hit && hit.time_of_impact <= 1e-4 && movingBody(hit.collider) && this.skipped.length < MAX_SKIPPED) {
      this.skipped.push(hit.collider)
      hit = this.world.castShape(start, rot, dir, this.shape, 0, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude, this.notSkipped)
    }
    if (!hit || hit.time_of_impact <= 1e-4) return null
    const point = { ...hit.witness1 }
    // Rapier stops a sweep early, by up to a few cm and differently for every pose: springs would read
    // that as motion. When the slab met the ground straight under its center (it rests flat on it),
    // that ray's distance is exact, and its normal is the one to push along.
    let distance = hit.time_of_impact
    let normal: Vec3 | null = null
    const under = rotate(rot, DOWN)
    if (dot(dir, under) > 0.999) {
      this.ray.origin = start
      this.ray.dir = dir
      const floor = this.world.castRayAndGetNormal(this.ray, maxDistance + this.halfThickness, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude, this.notSkipped)
      if (floor) {
        const t = floor.timeOfImpact - this.halfThickness
        if (Math.abs(t - distance) < MAX_REFINE) {
          distance = t
          normal = { ...floor.normal }
        }
      }
    }
    return { distance, point, normal, body: movingBody(hit.collider) }
  }
}
