import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { attitudeOf } from './attitude'
import { assistRoll } from './rollAssist'

beforeAll(async () => {
  await RAPIER.init()
})

/** A free box in empty space, rolled by `roll` radians about its forward axis (-Z). */
const rolled = (roll: number) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setRotation({ x: 0, y: 0, z: Math.sin(-roll / 2), w: Math.cos(-roll / 2) }),
  )
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 3), body)
  return { world, body }
}

describe('roll assist', () => {
  it('leaves a body leaning a little alone', () => {
    const { body } = rolled(0.05)
    assistRoll(body, 150, 1 / 60)
    expect(body.angvel()).toEqual({ x: 0, y: 0, z: 0 })
  })

  it.each([[0.4], [-0.4]])('brings a body rolled %s rad back toward upright', (roll) => {
    const { world, body } = rolled(roll)
    const start = Math.abs(attitudeOf(body.rotation()).roll)
    for (let i = 0; i < 120; i++) {
      assistRoll(body, 150, 1 / 60)
      world.step()
    }
    expect(Math.abs(attitudeOf(body.rotation()).roll)).toBeLessThan(start / 2)
  })
})
