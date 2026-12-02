import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { attitudeOf } from './attitude'
import { assistRoll } from './rollAssist'

beforeAll(async () => {
  await RAPIER.init()
})

/**
 * A free box in empty space, heading -Z, its up tilted `roll` radians toward +X; moving at `speed`
 * (m/s) and turning at `yaw` (rad/s): a left turn for yaw > 0, its center toward -X.
 */
const body = (roll: number, speed = 0, yaw = 0, stiffness = 150, carried = 1) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setRotation({ x: 0, y: 0, z: Math.sin(-roll / 2), w: Math.cos(-roll / 2) }))
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 3), b)
  const drive = (): void => {
    b.setLinvel({ x: 0, y: 0, z: -speed }, true)
    b.setAngvel({ x: 0, y: yaw, z: 0 }, true)
  }
  const run = (): number => {
    for (let i = 0; i < 120; i++) {
      drive()
      assistRoll(b, stiffness, 1 / 60, b.mass() * carried, 1)
      // Keep only what the assist did to the roll.
      b.setAngvel({ x: b.angvel().x, y: 0, z: b.angvel().z }, true)
      b.setLinvel({ x: 0, y: 0, z: 0 }, true)
      world.step()
    }
    return Math.abs(attitudeOf(b.rotation()).roll)
  }
  return { run, start: Math.abs(roll) }
}

describe('roll assist', () => {
  it('pulls a body leaning out of a hard turn back toward upright', () => {
    const b = body(0.4, 15, 0.3, 150, 3)
    expect(b.run()).toBeLessThan(b.start / 2)
  })

  it('helps in proportion to what the body carries: a tractor under a loaded semitrailer, more than alone', () => {
    const alone = body(0.4, 15, 0.3, 150, 1).run()
    const towing = body(0.4, 15, 0.3, 150, 3).run()
    expect(towing).toBeLessThan(alone)
  })

  it('pushes no harder than a share of the turn, however stiff', () => {
    expect(body(0.4, 15, 0.3, 1e5).run()).toBeCloseTo(body(0.4, 15, 0.3, 1e7).run(), 3)
  })

  it('leaves a body alone when it is not turning: a curb, a side slope', () => {
    const b = body(0.4)
    expect(b.run()).toBeCloseTo(b.start, 3)
  })

  it('leaves a body leaning into the turn alone', () => {
    const b = body(-0.4, 15, 0.3)
    expect(b.run()).toBeCloseTo(b.start, 3)
  })

  it('leaves a little lean alone', () => {
    const b = body(0.05, 15, 0.3)
    expect(b.run()).toBeCloseTo(0.05, 3)
  })
})
