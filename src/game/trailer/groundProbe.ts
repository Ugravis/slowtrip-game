import type RAPIER from '@dimforge/rapier3d-compat'
import type { World } from '@dimforge/rapier3d-compat'
import { WHEEL_QUERY_GROUPS } from '@/game/physics/groups'
import type { GroundProbe } from './ramps'

export type GroundProbeApi = Pick<typeof RAPIER, 'Ray' | 'QueryFilterFlags'>

/**
 * What a carrier's ramps rest on: the static world under a point (terrain, blocks), straight down.
 * Vehicles, trailers and props are skipped: a ramp never rests on the vehicle backing up it.
 */
export const createGroundProbe = (world: World, rapier: GroundProbeApi): GroundProbe => {
  const { Ray, QueryFilterFlags } = rapier
  const ray = new Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  const flags = QueryFilterFlags.EXCLUDE_DYNAMIC | QueryFilterFlags.EXCLUDE_KINEMATIC | QueryFilterFlags.EXCLUDE_SENSORS
  return (x, y, z, maxDistance) => {
    ray.origin.x = x
    ray.origin.y = y
    ray.origin.z = z
    const hit = world.castRay(ray, maxDistance, true, flags, WHEEL_QUERY_GROUPS)
    return hit ? y - hit.timeOfImpact : null
  }
}
