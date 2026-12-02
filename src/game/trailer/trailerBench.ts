import RAPIER, { type World } from '@dimforge/rapier3d-compat'
import { DECK_COLLIDER_GROUPS, TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { yawQuat } from '@/game/vehicle/attitude'
import { Trailer } from './trailer'
import { TRAILERS, stepRampBox, type TrailerId } from './trailerConfig'

/**
 * Headless trailer for the tests: same bodies, colliders and collision groups as the scene. Call
 * `await RAPIER.init()` first. The chassis starts at (x, y, z), facing -Z.
 */
export const createTrailer = <Id = string>(world: World, id: TrailerId, x: number, y: number, z: number): Trailer<Id> => {
  const { spec, tuning } = TRAILERS[id]
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(yawQuat(0)).setCanSleep(true))
  spec.body.forEach(({ halfExtents: h, center: o }, i) => {
    const groups = spec.carrier?.deck.includes(i) ? DECK_COLLIDER_GROUPS : TRAILER_COLLIDER_GROUPS
    world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(o.x, o.y, o.z).setDensity(0).setCollisionGroups(groups), body)
  })
  const stands = spec.stands.map(({ halfExtents: h, center: o }) =>
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(o.x, o.y, o.z).setDensity(0).setFriction(1).setCollisionGroups(TRAILER_COLLIDER_GROUPS),
      body,
    ),
  )
  const steps = spec.carrier?.steps
  if (steps) {
    const b = stepRampBox(steps)
    for (const x of steps.lanes)
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(steps.width / 2, steps.thickness / 2, b.halfLength)
          .setTranslation(x, b.y, b.z)
          .setRotation({ x: Math.sin(b.tilt / 2), y: 0, z: 0, w: Math.cos(b.tilt / 2) })
          .setDensity(0)
          .setFriction(1)
          .setCollisionGroups(DECK_COLLIDER_GROUPS),
        body,
      )
  }
  // A carrier's ramps: drivable planks that push nothing (no solver contacts), stowed until lowered.
  const ramps = (spec.carrier?.ramps.lanes ?? []).map(() => {
    const r = spec.carrier!.ramps
    return world.createCollider(RAPIER.ColliderDesc.cuboid(r.width / 2, r.thickness / 2, r.length / 2).setDensity(0).setFriction(1).setSolverGroups(0), body)
  })
  return new Trailer<Id>(world, RAPIER, body, spec, tuning, stands, ramps)
}
