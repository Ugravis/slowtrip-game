import RAPIER, { type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN, type DrivetrainState } from './drivetrain'
import { DT, G, createFlatWorld, createMilitary, createSolid, createTruck, run } from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, type VehicleTuning } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const deg = (d: number) => (d * Math.PI) / 180
const go = (drivetrain: Partial<DrivetrainState>, throttle = 1) => ({
  throttle,
  steer: 0,
  handbrake: false,
  drivetrain: { ...DEFAULT_DRIVETRAIN, ...drivetrain },
})
/** Distance covered from where the run starts. */
const travel = (world: World, sim: VehicleSim, tuning: VehicleTuning, seconds: number, d: Partial<DrivetrainState>) => {
  const p0 = sim.chassis.translation()
  run(world, sim, tuning, seconds, go(d))
  const p1 = sim.chassis.translation()
  return Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)
}

/**
 * Flat ground (top at y = 0) with a bottomless pit under the left wheels of the
 * truck's rear tandem (vehicle at the origin facing -Z): those two wheels hang,
 * the truck stands on the four others. The pit ends 2 m ahead of the tires.
 */
const pitWorld = (): World => {
  const { spec } = VEHICLES.truck
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  const left = -spec.track / 2
  const pit = { x0: left - 0.8, x1: left + 0.5, z0: spec.axles[1]!.z - spec.wheelRadius - 2, z1: 100 }
  const slab = (x0: number, x1: number, z0: number, z1: number) =>
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, 1, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, -1, (z0 + z1) / 2),
      body,
    )
  slab(-100, pit.x0, -100, 100)
  slab(pit.x1, 100, -100, 100)
  slab(pit.x0, pit.x1, -100, pit.z0)
  return world
}

describe('off-road: wheels in the air (6x6, both rear-left wheels over a pit)', () => {
  const { tuning } = VEHICLES.truck
  const setup = () => {
    const world = pitWorld()
    const sim = createTruck(world, 1.4)
    run(world, sim, tuning, 2, { throttle: 0, steer: 0, handbrake: true })
    return { world, sim }
  }

  it('6x4 with open diffs is stuck: each driven axle has a hanging wheel', () => {
    const { world, sim } = setup()
    expect(sim.wheelStates[2]!.inContact || sim.wheelStates[4]!.inContact).toBe(false)
    expect(travel(world, sim, tuning, 3, {})).toBeLessThan(0.2)
  })

  // The truck rocks onto its diagonal: the front-right tire is nearly unloaded, so the open front
  // diff gives both front wheels only what that one can grip, and the housing rests on the edge.
  it('all-wheel drive with open diffs is still stuck: the front axle is cross-axled', () => {
    const { world, sim } = setup()
    expect(travel(world, sim, tuning, 3, { allWheelDrive: true })).toBeLessThan(0.2)
  })

  it('diff lock drives it out on the wheels that grip', () => {
    for (const d of [{ diffLock: true }, { diffLock: true, allWheelDrive: true }]) {
      const { world, sim } = setup()
      expect(travel(world, sim, tuning, 3, d)).toBeGreaterThan(1.5)
    }
  })
})

describe('off-road: muddy climb', () => {
  // The tilted ground rises toward -Z: facing -Z (yaw 0) is uphill.
  const climb = (slope: number, d: Partial<DrivetrainState>) => {
    const tuning = { ...VEHICLES.solidAxle.tuning, frictionSlip: 0.6 }
    const world = createFlatWorld(deg(slope))
    const sim = createSolid(world, 1.0, tuning)
    sim.resetPose({ x: 0, y: 1.0, z: 0 }, 0)
    run(world, sim, tuning, 2, { throttle: 0, steer: 0, handbrake: true })
    const z0 = sim.chassis.translation().z
    run(world, sim, tuning, 6, go(d))
    return z0 - sim.chassis.translation().z
  }

  it('2WD on the mud slope reads as a grip limit, not a power one', () => {
    const tuning = { ...VEHICLES.solidAxle.tuning, frictionSlip: 0.6 }
    const world = createFlatWorld(deg(20))
    const sim = createSolid(world, 1.0, tuning)
    sim.resetPose({ x: 0, y: 1.0, z: 0 }, 0)
    run(world, sim, tuning, 2, { throttle: 0, steer: 0, handbrake: true })
    run(world, sim, tuning, 2, go({ lowRange: true }))
    expect(sim.drivetrain.limit).toBe('grip')
  })

  // Grip needed: tan 20° = 0.36. The rear tires carry about 55 % of the weight on the climb:
  // 0.6 · 0.55 = 0.33 in 2WD, 0.6 with every wheel driven. Low range: 1st gear in high range
  // (6400 N) cannot lift 2 t up 20° (6.7 kN), so grip alone decides.
  it('2WD slides back on a 20° mud slope, all-wheel drive climbs it', () => {
    expect(climb(20, { lowRange: true })).toBeLessThan(1)
    expect(climb(20, { allWheelDrive: true, lowRange: true })).toBeGreaterThan(10)
  })
})

describe('off-road: heavy climb', () => {
  const climb = (d: Partial<DrivetrainState>) => {
    const { tuning } = VEHICLES.military
    const world = createFlatWorld(deg(20))
    const sim = createMilitary(world, 1.7)
    sim.resetPose({ x: 0, y: 1.7, z: 0 }, 0)
    run(world, sim, tuning, 2, { throttle: 0, steer: 0, handbrake: true })
    const z0 = sim.chassis.translation().z
    run(world, sim, tuning, 8, go(d))
    return { distance: z0 - sim.chassis.translation().z, limit: sim.drivetrain.limit, load: sim.drivetrain.load }
  }

  it('the 10x10 stalls on a 20° slope in high range: a power limit, engine fully loaded', () => {
    const r = climb({ allWheelDrive: true })
    expect(r.distance).toBeLessThan(1)
    expect(r.limit).toBe('power')
    expect(r.load).toBeGreaterThan(0.8)
  })

  it('low range climbs it', () => {
    expect(climb({ allWheelDrive: true, lowRange: true }).distance).toBeGreaterThan(5)
  })
})
