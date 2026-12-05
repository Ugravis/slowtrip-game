import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { LEVELING, chassisMass } from './payload'
import { IDLE, createFlatWorld, createIndependent, createMilitary, createSolid, createTruck, run } from './testBench'
import { VEHICLES, boxInertia, type VehicleId } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

describe('chassisMass', () => {
  const spec = VEHICLES.truck.spec

  it('is the spec alone without a load', () => {
    const p = chassisMass(spec, 0, { x: 0, y: 2, z: 2 }, { x: 1, y: 1, z: 1 })
    expect(p.mass).toBe(spec.mass)
    expect(p.centerOfMass).toEqual(spec.centerOfMass)
    expect(p.inertia).toEqual(boxInertia(spec))
  })

  it('moves the center of mass toward the load and grows the inertia', () => {
    const bay = spec.cargo!
    const p = chassisMass(spec, 3000, bay.center, bay.halfExtents)
    const share = 3000 / (spec.mass + 3000)
    expect(p.mass).toBe(spec.mass + 3000)
    expect(p.centerOfMass.z).toBeCloseTo(spec.centerOfMass.z + (bay.center.z - spec.centerOfMass.z) * share)
    const box = boxInertia(spec)
    expect(p.inertia.x).toBeGreaterThan(box.x)
    expect(p.inertia.y).toBeGreaterThan(box.y)
  })
})

/** The vehicles with a load bay (the full-size pick-up's bed went to its gooseneck ball). */
const MAKERS: Partial<Record<VehicleId, (w: RAPIER.World) => ReturnType<typeof createIndependent> | ReturnType<typeof createSolid>>> = {
  sedan: (w) => createIndependent(w, 1.2, undefined, 'sedan'),
  independent: (w) => createIndependent(w),
  van: (w) => createIndependent(w, 1.2, undefined, 'van'),
  van4x4: (w) => createSolid(w, 1.4, undefined, 'van4x4'),
  truck: (w) => createTruck(w),
  military: (w) => createMilitary(w),
}

describe('full load', () => {
  for (const id of Object.keys(MAKERS) as VehicleId[])
    it(`${id} settles a little under its rated load, level and off the bump stops`, () => {
      const { tuning, spec } = VEHICLES[id]
      const bay = spec.cargo!
      const settle = (load: number) => {
        const world = createFlatWorld()
        const sim = MAKERS[id]!(world)
        if (load > 0) sim.setPayload(load, bay.center, LEVELING)
        run(world, sim, tuning, 4, { ...IDLE, handbrake: true })
        const shortest = Math.min(...sim.wheelStates.map((w) => w.suspensionLength))
        const q = sim.chassis.rotation()
        const pitch = Math.asin(2 * (q.w * q.x - q.y * q.z))
        return { y: sim.chassis.translation().y, shortest, pitch, speed: Math.hypot(...Object.values(sim.chassis.linvel())) }
      }
      const empty = settle(0)
      const full = settle(bay.maxMass)
      expect(full.y).toBeLessThan(empty.y - 0.003)
      expect(full.shortest).toBeGreaterThan(tuning.restLength - tuning.maxTravel + 0.04)
      expect(full.speed).toBeLessThan(empty.speed + 0.02)
      // Self-leveling: the body stays within 1.5° of its empty attitude.
      expect(Math.abs(full.pitch - empty.pitch)).toBeLessThan((1.5 * Math.PI) / 180)
    })
})
