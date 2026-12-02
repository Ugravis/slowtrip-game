import RAPIER, { type World } from '@dimforge/rapier3d-compat'
import { TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { yawQuat } from '@/game/vehicle/attitude'
import { Trailer } from './trailer'
import { TRAILERS, type TrailerId } from './trailerConfig'

/**
 * Headless trailer for the tests: same bodies, colliders and collision groups as the scene. Call
 * `await RAPIER.init()` first. The chassis starts at (x, y, z), facing -Z.
 */
export const createTrailer = <Id = string>(world: World, id: TrailerId, x: number, y: number, z: number): Trailer<Id> => {
  const { spec, tuning } = TRAILERS[id]
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(yawQuat(0)).setCanSleep(true))
  for (const { halfExtents: h, center: o } of spec.body) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(o.x, o.y, o.z).setDensity(0).setCollisionGroups(TRAILER_COLLIDER_GROUPS), body)
  }
  const stands = spec.stands.map(({ halfExtents: h, center: o }) =>
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(o.x, o.y, o.z).setDensity(0).setFriction(1).setCollisionGroups(TRAILER_COLLIDER_GROUPS),
      body,
    ),
  )
  return new Trailer<Id>(world, RAPIER, body, spec, tuning, stands)
}
