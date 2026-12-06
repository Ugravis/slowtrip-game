import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { attitudeOf, headingOf, toWorld } from './attitude'
import { ArticulatedVehicle } from './articulatedVehicle'
import { DT, IDLE, createFlatWorld, createIndependent, run } from './testBench'
import { VEHICLES } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const tuning = VEHICLES.loader.tuning
const AWD = { allWheelDrive: true, diffLock: false, lowRange: false }

const create = (world: RAPIER.World): ArticulatedVehicle => {
  const sim = createIndependent(world, 1.0, undefined, 'loader')
  if (!(sim instanceof ArticulatedVehicle)) throw new Error('not articulated')
  return sim
}

describe('wheel loader', () => {
  it('leaves the factory in all-wheel drive', () => {
    expect(VEHICLES.loader.spec.driveline.allWheelDriveAtStart).toBe(true)
  })

  it('folds at a standstill: both frames swing, half each about a centered hinge, the axles rolling in place', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 2, IDLE)
    const axle = (): Vec3 => toWorld(sim.chassis.translation(), sim.chassis.rotation(), { x: 0, y: 0, z: VEHICLES.loader.spec.axles[1]!.z })
    const start = axle()
    const yaw0 = headingOf(sim.chassis.rotation())
    run(world, sim, tuning, 3, { ...IDLE, steer: -1, drivetrain: AWD })
    expect(sim.angle).toBeCloseTo(tuning.maxSteer, 2)
    // Folding left: the rear frame turns right, the front frame left.
    const rear = headingOf(sim.chassis.rotation()) - yaw0
    expect(rear).toBeLessThan(-0.3)
    expect(rear + sim.angle).toBeGreaterThan(0.3)
    // Still on its four wheels: the front frame's mass swung with it.
    expect(sim.wheelStates.every((w) => w.inContact)).toBe(true)
    expect(Math.abs(attitudeOf(sim.chassis.rotation()).roll)).toBeLessThan(0.03)
    // The rear axle turns about its own center.
    const p = axle()
    expect(Math.hypot(p.x - start.x, p.z - start.z)).toBeLessThan(0.25)
    world.free()
  })

  it('keeps its fold once the steer is let go, and folds only with the engine running', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 1, IDLE)
    run(world, sim, tuning, 1, { ...IDLE, steer: 1 })
    // Let go: the rams ease out, then hold.
    run(world, sim, tuning, 0.3, IDLE)
    const folded = sim.angle
    expect(folded).toBeLessThan(-0.2)
    run(world, sim, tuning, 2, IDLE)
    expect(sim.angle).toBeCloseTo(folded, 3)
    run(world, sim, tuning, 2, { ...IDLE, steer: -1, engineOn: false })
    expect(sim.angle).toBeCloseTo(folded, 3)
    world.free()
  })

  it('eases the steering in and out, and into full lock', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 1, IDLE)
    const rates: number[] = []
    let last = sim.angle
    run(world, sim, tuning, 2, { ...IDLE, steer: -1 }, () => {
      rates.push((sim.angle - last) / DT)
      last = sim.angle
    })
    // Slow at first, full rate midway, slowing again before the lock.
    expect(rates[2]!).toBeLessThan(tuning.steerRate * 0.3)
    expect(Math.max(...rates)).toBeCloseTo(tuning.steerRate, 1)
    expect(sim.angle).toBeCloseTo(tuning.maxSteer, 2)
    const peak = rates.indexOf(Math.max(...rates))
    const i = rates.findIndex((r, k) => k > peak && r < tuning.steerRate * 0.5)
    expect(rates[i - 1]!).toBeGreaterThan(rates[i]!)
    world.free()
  })

  it('turns about 5.2 m to the outer tire at full lock, both axles in one track', () => {
    const spec = VEHICLES.loader.spec
    const half = spec.wheelBase / 2
    const g = tuning.maxSteer
    // Rear axle center's radius about the turning center, the hinge halfway between the axles.
    const axleRadius = (half + half * Math.cos(g)) / Math.sin(g)
    expect(axleRadius + spec.track / 2 + spec.wheelWidth / 2).toBeCloseTo(5.2, 1)
  })

  it('follows the hinge geometry on the move', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 2, IDLE)
    run(world, sim, tuning, 5, { throttle: 0.25, steer: 1, handbrake: false, drivetrain: AWD })
    // Let go: the fold holds, so the turn settles at a steady angle.
    run(world, sim, tuning, 3, { throttle: 0.25, steer: 0, handbrake: false, drivetrain: AWD })
    const half = VEHICLES.loader.spec.wheelBase / 2
    const g = Math.abs(sim.angle)
    const radius = Math.abs(sim.forwardSpeed() / sim.chassis.angvel().y)
    // Within a few percent: the tires slip at an angle under the side load, the heavy front frame swung inside.
    const ratio = radius / ((half + half * Math.cos(g)) / Math.sin(g))
    expect(ratio).toBeGreaterThan(0.92)
    expect(ratio).toBeLessThan(1.1)
    world.free()
  })

  it('tops out near 37 km/h in high range', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 24, { throttle: 1, steer: 0, handbrake: false, drivetrain: AWD })
    expect(sim.forwardSpeed() * 3.6).toBeGreaterThan(33)
    expect(sim.forwardSpeed() * 3.6).toBeLessThan(39)
    world.free()
  })

  it('sits two thirds on its rear axle, evenly across it', () => {
    const world = createFlatWorld()
    const sim = create(world)
    run(world, sim, tuning, 3, { ...IDLE, handbrake: true })
    const [, , rl, rr] = sim.wheelStates
    expect(rl!.load).toBeCloseTo(rr!.load, -2)
    // Two thirds of the weight on the rear axle.
    const total = sim.wheelStates.reduce((s, w) => s + w.load, 0)
    expect((rl!.load + rr!.load) / total).toBeGreaterThan(0.6)
    world.free()
  })
})
