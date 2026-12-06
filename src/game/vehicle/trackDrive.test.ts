import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { createFlatWorld, createTracked, run } from './testBench'
import { turnDiffCap } from './trackDrive'
import { VEHICLES } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const drive = (throttle: number, steer = 0): DriveInput => ({ throttle, steer, handbrake: false, drivetrain: DEFAULT_DRIVETRAIN })

describe('turn limit', () => {
  it('widens the turn with the speed, so the sideways pull stays near 0.3 g', () => {
    expect(turnDiffCap(2, 2.4)).toBeCloseTo(1.8)
    expect(turnDiffCap(12, 2.4)).toBeCloseTo(0.3)
  })
})

describe('mechanical track drive', () => {
  const T = VEHICLES.fastTracked.tuning

  it('shifts up to top gear and reaches about its top speed', () => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, 'fastTracked')
    // From the ground's far end: the run takes about 300 m.
    sim.chassis.setTranslation({ x: 0, y: 1.1, z: 195 }, true)
    run(world, sim, T, 1)
    const gears = new Set<number>()
    // Engine, gears and tracks to spin up and the track losses growing with speed: about 30 s to get there.
    run(world, sim, T, 30, drive(1), () => gears.add(sim.drivetrain.gearbox.gear))
    expect([...gears]).toEqual([0, 1, 2, 3])
    expect(sim.forwardSpeed()).toBeGreaterThan(0.85 * T.maxSpeed)
  })

  it('turns at speed without skidding wide, brakes at about half a g and backs up in reverse', () => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, 'fastTracked')
    run(world, sim, T, 1)
    run(world, sim, T, 7, drive(1))
    let pull = 0
    run(world, sim, T, 3, drive(1, 1), () => (pull = Math.max(pull, Math.abs(sim.chassis.angvel().y * sim.forwardSpeed()))))
    expect(pull).toBeGreaterThan(1.5)
    expect(pull).toBeLessThan(3.5)
    const v0 = sim.forwardSpeed()
    let t = 0
    run(world, sim, T, 1, drive(-1), () => (t += 1 / 60))
    expect(v0 - sim.forwardSpeed()).toBeGreaterThan(3.5)
    run(world, sim, T, 6, drive(-1))
    expect(sim.drivetrain.gearbox.gear).toBe(-1)
    expect(sim.forwardSpeed()).toBeLessThan(-2.5)
  })

  it('pivots in neutral', () => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, 'fastBogie')
    run(world, sim, VEHICLES.fastBogie.tuning, 1)
    let yaw = 0
    run(world, sim, VEHICLES.fastBogie.tuning, 3, drive(0, 1), () => (yaw = sim.chassis.angvel().y))
    expect(Math.abs(yaw)).toBeGreaterThan(0.2)
    expect(Math.hypot(sim.chassis.translation().x, sim.chassis.translation().z)).toBeLessThan(1)
  })

  it('keeps turning the same way, backing up then stopped, until the steer is let go', () => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, 'fastTracked')
    run(world, sim, T, 1)
    run(world, sim, T, 4, drive(-1, 1))
    // Backing up, the nose swings away from the steer: counter-clockwise seen from above.
    expect(sim.chassis.angvel().y).toBeGreaterThan(0)
    run(world, sim, T, 16, drive(0, 1))
    expect(Math.abs(sim.forwardSpeed())).toBeLessThan(0.3)
    expect(sim.chassis.angvel().y).toBeGreaterThan(0)
    run(world, sim, T, 1, drive(0))
    run(world, sim, T, 2, drive(0, 1))
    expect(sim.chassis.angvel().y).toBeLessThan(0)
  })
})

describe('obstacles', () => {
  it('a log slows a loaded drive: climbing it costs the tracks work', () => {
    const world = createFlatWorld()
    const log = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.25, -20).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }))
    world.createCollider(RAPIER.ColliderDesc.cylinder(4, 0.25).setCollisionGroups(STATIC_COLLIDER_GROUPS), log)
    const sim = createTracked(world, 1.1, undefined, 'carrier')
    const T = VEHICLES.carrier.tuning
    run(world, sim, T, 1)
    let cruise = 0
    let low = Infinity
    run(world, sim, T, 14, drive(1), () => {
      const z = sim.chassis.translation().z
      if (z > -16) cruise = sim.forwardSpeed()
      else if (z > -26) low = Math.min(low, sim.forwardSpeed())
    })
    expect(low).toBeLessThan(0.85 * cruise)
    expect(sim.chassis.translation().z).toBeLessThan(-30)
  })
})
