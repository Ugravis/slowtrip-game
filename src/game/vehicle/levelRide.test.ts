import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { attitudeOf } from './attitude'
import { axleSpringScales } from './suspension'
import { IDLE, createFlatWorld, createIndependent, createMilitary, createSolid, createTracked, createTruck, run } from './testBench'
import { VEHICLES, type VehicleId } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

describe('axleSpringScales', () => {
  it('follows the lever rule on two axles and averages 1', () => {
    const k = axleSpringScales({ axles: [{ z: -1, steer: 1, driven: true }, { z: 2, steer: 0, driven: false }], centerOfMass: { x: 0, y: 0, z: 0 } })
    // Two thirds of the weight on the front axle.
    expect(k[0]! / (k[0]! + k[1]!)).toBeCloseTo(2 / 3)
    expect((k[0]! + k[1]!) / 2).toBeCloseTo(1)
  })

  it('leaves a centered vehicle alone', () => {
    expect(axleSpringScales(VEHICLES.independent.spec)).toEqual([1, 1])
  })
})

const MAKERS: Record<VehicleId, (w: RAPIER.World) => ReturnType<typeof createIndependent> | ReturnType<typeof createSolid> | ReturnType<typeof createTracked>> = {
  gt3: (w) => createIndependent(w, 1.2, undefined, 'gt3'),
  sedan: (w) => createIndependent(w, 1.2, undefined, 'sedan'),
  independent: (w) => createIndependent(w),
  solidAxle: (w) => createSolid(w),
  pickup: (w) => createSolid(w, 1.2, undefined, 'pickup'),
  van: (w) => createIndependent(w, 1.2, undefined, 'van'),
  van4x4: (w) => createSolid(w, 1.4, undefined, 'van4x4'),
  truck: (w) => createTruck(w),
  tractor: (w) => createSolid(w, 1.4, undefined, 'tractor'),
  heavyTractor: (w) => createSolid(w, 1.4, undefined, 'heavyTractor'),
  rigidTruck: (w) => createSolid(w, 1.4, undefined, 'rigidTruck'),
  military: (w) => createMilitary(w),
  carrier: (w) => createTracked(w),
  bogieCarrier: (w) => createTracked(w, 1.1, undefined, 'bogieCarrier'),
  fastTracked: (w) => createTracked(w, 1.1, undefined, 'fastTracked'),
  fastBogie: (w) => createTracked(w, 1.1, undefined, 'fastBogie'),
  excavator: (w) => createTracked(w, 1.1, undefined, 'excavator'),
  crawler: (w) => createTracked(w, 1.1, undefined, 'crawler'),
  loader: (w) => createIndependent(w, 1.0, undefined, 'loader'),
}

const TRACTORS: VehicleId[] = ['tractor', 'heavyTractor', 'rigidTruck']

describe('level ride', () => {
  for (const id of Object.keys(MAKERS) as VehicleId[])
    it(`${id} sits level at rest`, () => {
      const world = createFlatWorld()
      const sim = MAKERS[id](world)
      run(world, sim, VEHICLES[id].tuning, 4, { ...IDLE, handbrake: true })
      const q = sim.chassis.rotation()
      const pitch = Math.asin(2 * (q.w * q.x - q.y * q.z))
      // Tractors without their semitrailer: most of the weight on the steered axle's two tires, which
      // squash more than the drive axles' (one tire stiffness per vehicle): a little nose-down.
      expect(Math.abs(pitch) * (180 / Math.PI), id).toBeLessThan(TRACTORS.includes(id) ? 0.6 : 0.3)
      // No lean either: every wheel pair reads its speeds before any impulse lands.
      expect(Math.abs(attitudeOf(q).roll) * (180 / Math.PI), id).toBeLessThan(0.05)
    })
})

describe('fast turns', () => {
  for (const id of Object.keys(MAKERS) as VehicleId[])
    it(`${id} stays on its wheels at full lock from 16 m/s`, () => {
      const world = createFlatWorld()
      const sim = MAKERS[id](world)
      run(world, sim, VEHICLES[id].tuning, 2, { ...IDLE, handbrake: true })
      // Launched north (-Z), axles too.
      for (const b of sim.bodies) b.setLinvel({ x: 0, y: 0, z: -16 }, true)
      run(world, sim, VEHICLES[id].tuning, 3, { throttle: 0.6, steer: 1, handbrake: false })
      expect(Math.abs(attitudeOf(sim.chassis.rotation()).roll) * (180 / Math.PI), id).toBeLessThan(20)
    })
})
