import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { DT, createFlatWorld, createIndependent } from './testBench'
import { VEHICLES } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

describe('solid wheels', () => {
  it('push a low beam the suspension sweeps ignore, the body passing over it', () => {
    const world = createFlatWorld()
    const car = createIndependent(world, 1.2, undefined, 'sedan')
    const { spec, tuning } = VEHICLES.sedan
    // A trailer drawbar's height (15 cm) in line with the left wheels, 3 m ahead: under the sills.
    const beam = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-spec.track / 2, 0.075, -6))
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 0.075, 0.6).setMass(80).setCollisionGroups(TRAILER_COLLIDER_GROUPS), beam)
    for (let i = 0; i < 60; i++) {
      car.step({ throttle: 0, steer: 0, handbrake: true }, tuning, DT)
      world.step()
      car.afterStep()
    }
    const start = beam.translation().z
    for (let i = 0; i < 4 / DT; i++) {
      car.step({ throttle: 0.3, steer: 0, handbrake: false }, tuning, DT)
      world.step()
      car.afterStep()
    }
    // Shoved ahead by the front tire, not driven through.
    expect(beam.translation().z).toBeLessThan(start - 0.5)
  })
})
