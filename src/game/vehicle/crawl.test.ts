import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { createBoulderWorld, createIndependent, createSolid, run } from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, type VehicleId } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

type Make = (world: RAPIER.World) => VehicleSim
const SIMS: [VehicleId, Make][] = [
  ['solidAxle', (w) => createSolid(w)],
  ['independent', (w) => createIndependent(w)],
]
const drive = (lowRange: boolean, throttle: number) => ({
  throttle,
  steer: 0,
  handbrake: false,
  drivetrain: { ...DEFAULT_DRIVETRAIN, allWheelDrive: true, diffLock: true, lowRange },
})
const geometry = (id: VehicleId) => VEHICLES[id].spec as { wheelRadius: number; axles: { z: number }[] }

describe('launch from a standstill', () => {
  // Full pedal from 0 km/h: 2 m/s within 0.3 s in low range, hard to dose over rocks.
  it.each(SIMS.flatMap(([id, make]) => [false, true].map((low) => [id, low, make] as const)))(
    '%s (low range: %s) eases off, then picks up speed',
    (id, low, make) => {
      const world = createBoulderWorld(-60, 0.1, 0)
      const sim = make(world)
      const { tuning } = VEHICLES[id]
      run(world, sim, tuning, 2)
      run(world, sim, tuning, 0.3, drive(low, 1))
      expect(sim.forwardSpeed()).toBeLessThan(0.4)
      run(world, sim, tuning, 1.2, drive(low, 1))
      expect(sim.forwardSpeed()).toBeGreaterThan(3)
      world.free()
    },
  )
})

/**
 * Rolls at 1 m/s up to a rock as tall as the wheel's axle, then floors it for 3 s.
 * Returns the fastest the vehicle rolls back meanwhile, in m/s (negative).
 */
const hitRock = (id: VehicleId, make: Make, lowRange: boolean, height: number): number => {
  const { tuning } = VEHICLES[id]
  const { wheelRadius, axles } = geometry(id)
  const face = axles[0]!.z - wheelRadius - 2
  const world = createBoulderWorld(face - 0.4, 0.4, height)
  const sim = make(world)
  run(world, sim, tuning, 2)
  const input = drive(lowRange, 0)
  let contact = false
  let steps = 0
  let back = 0
  run(world, sim, tuning, 7, input, () => {
    const v = sim.forwardSpeed()
    if (!contact) contact = sim.chassis.translation().z + axles[0]!.z - wheelRadius < face + 0.02
    if (!contact) input.throttle = Math.min(1, Math.max(0, (1 - v) * 2))
    else if (steps++ < 180) {
      input.throttle = 1
      back = Math.min(back, v)
    }
  })
  world.free()
  return back
}

describe('rocks too tall to climb in high range', () => {
  // The tire squashed against the edge gave the whole push back, and a solid axle housing striking
  // the rock relayed the solver's recovery to the chassis: thrown back at up to 2.7 m/s.
  it('solid axle 4x4 is not thrown back off a 55 cm rock', () => {
    expect(hitRock('solidAxle', SIMS[0]![1], false, 0.55)).toBeGreaterThan(-1)
  })

  it('independent 4x4 is not thrown back off a 55 cm rock', () => {
    expect(hitRock('independent', SIMS[1]![1], false, 0.55)).toBeGreaterThan(-0.85)
  })

  // As tall as the wheel's axle: 46 cm for the full-size pick-up, 39 cm for the mid-size one. The full-size one's
  // body is the drawn model's hulls, bumpers included: its box inertia is 12% up, its roll back too (0.16 m/s).
  it.each(SIMS)('%s barely rolls back off an axle-high rock in low range', (id, make) => {
    expect(hitRock(id, make, true, geometry(id).wheelRadius)).toBeGreaterThan(-0.18)
  })
})
