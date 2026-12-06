import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { createFlatWorld, createSolid } from './testBench'
import { seatBoxes } from './cockpit'
import { PICKUP_HULLS } from './models/pickupHulls'
import { VEHICLES, bodyBounds } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

describe('body hulls from the drawn model', () => {
  const { body } = VEHICLES.pickup.spec

  it('box each hull by its points', () => {
    for (const v of body) {
      for (const p of v.hull ?? []) {
        for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(p[k] - v.center[k])).toBeLessThanOrEqual(v.halfExtents[k] + 1e-9)
      }
    }
    expect(bodyBounds(VEHICLES.pickup.spec)).toEqual(bodyBounds(VEHICLES.solidAxle.spec))
  })

  it('keep the bed hollow: a walker drops onto its floor, not onto its rails', () => {
    const world = createFlatWorld()
    const sim = createSolid(world, 1.2, undefined, 'pickup')
    world.step()
    const at = sim.chassis.translation()
    const ray = new RAPIER.Ray({ x: at.x, y: at.y + 3, z: at.z + 2 }, { x: 0, y: -1, z: 0 })
    const hit = world.castRay(ray, 5, true)
    expect(hit).not.toBeNull()
    const y = at.y + 3 - hit!.timeOfImpact
    // The bed floor (0.3 up the chassis), well below the side rails' top (0.735).
    expect(y - at.y).toBeCloseTo(0.3, 1)
    world.free()
  })

  it('keeps the kit seats inside the cab', () => {
    const { cockpit, parts } = VEHICLES.pickup.spec
    const cab = PICKUP_HULLS.find((h) => h.name === 'cab')!.points
    const rear = Math.max(...cab.map((p) => p.z))
    const side = Math.max(...cab.map((p) => p.x))
    const seats = [cockpit!.hip, ...(parts?.passengers ?? []).map((p) => p.hip)].map((hip, i) => ({
      boxes: seatBoxes({ ...cockpit!, hip }),
      width: i === 0 ? undefined : parts!.passengers![i - 1]!.width,
    }))
    for (const { boxes, width } of seats) {
      for (const b of boxes) {
        const w = (width ?? b.size.x) / 2
        // Corners of the box tipped back by its tilt (about x), chassis space.
        for (const [sy, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
          const y = (sy * b.size.y) / 2
          const z = (sz * b.size.z) / 2
          const cz = b.center.z + y * Math.sin(b.tilt) + z * Math.cos(b.tilt)
          expect(cz).toBeLessThan(rear)
          expect(Math.abs(b.center.x) + w).toBeLessThan(side)
        }
      }
    }
  })
})
