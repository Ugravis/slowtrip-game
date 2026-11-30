import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { Parking } from './parking'
import { DT, IDLE, createFlatWorld, createIndependent, createTruck } from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const PARKED = { ...IDLE, handbrake: true }

/** Steps like the scene loop: the simulation only while the parking lets it. */
const run = (world: RAPIER.World, sim: VehicleSim, parking: Parking, seconds: number, canPark = true): number => {
  let stepped = 0
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    if (parking.update(canPark, DT)) {
      sim.step(PARKED, VEHICLES[sim.spec.kind === 'independent' ? 'sedan' : 'truck'].tuning, DT)
      stepped++
    }
    world.step()
    if (!parking.asleep) sim.afterStep()
  }
  return stepped
}

describe('Parking', () => {
  for (const [name, make] of [
    ['independent', (w: RAPIER.World) => createIndependent(w, 1.2, undefined, 'sedan')],
    ['solid axle', (w: RAPIER.World) => createTruck(w)],
  ] as const)
    it(`puts a settled ${name} vehicle to sleep where it stands`, () => {
      const world = createFlatWorld()
      const sim = make(world)
      const parking = new Parking(sim.bodies)
      run(world, sim, parking, 4)
      expect(parking.asleep).toBe(true)
      expect(sim.bodies.every((b) => b.isSleeping())).toBe(true)
      const y = sim.chassis.translation().y
      expect(run(world, sim, parking, 3)).toBe(0)
      expect(sim.chassis.translation().y).toBeCloseTo(y, 4)
    })

  it('wakes when something hits the vehicle, then settles again', () => {
    const world = createFlatWorld()
    const sim = createIndependent(world, 1.2, undefined, 'sedan')
    const parking = new Parking(sim.bodies)
    run(world, sim, parking, 4)
    const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 3, 0))
    world.createCollider(RAPIER.ColliderDesc.ball(0.3).setDensity(2000), ball)
    expect(run(world, sim, parking, 1)).toBeGreaterThan(0)
    // The ball rolls off the roof, the vehicle settles again.
    run(world, sim, parking, 8)
    expect(parking.asleep).toBe(true)
  })

  it('wakes a vehicle that may no longer park', () => {
    const world = createFlatWorld()
    const sim = createIndependent(world, 1.2, undefined, 'sedan')
    const parking = new Parking(sim.bodies)
    run(world, sim, parking, 4)
    expect(parking.update(false, DT)).toBe(true)
    expect(parking.asleep).toBe(false)
  })
})
