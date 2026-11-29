import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DriveInput } from './driveLogic'
import {
  G,
  IDLE,
  createBumpyWorld,
  createFlatWorld as createWorld,
  createIndependent,
  createSolid,
  measureRide,
  run as runBench,
} from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, type SolidAxleSpec } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const run = (world: ReturnType<typeof createWorld>, sim: VehicleSim, seconds: number, input: DriveInput = IDLE, id: keyof typeof VEHICLES = 'solidAxle') =>
  runBench(world, sim, VEHICLES[id].tuning, seconds, input)

describe('IndependentVehicle', () => {
  it('settles at the static sag', () => {
    const world = createWorld()
    const sim = createIndependent(world)
    run(world, sim, 3, IDLE, 'independent')
    const t = VEHICLES.independent.tuning
    for (const s of sim.wheelStates) {
      expect(s.inContact).toBe(true)
      expect(s.suspensionLength).toBeCloseTo(t.restLength - G / (4 * t.stiffness), 1)
    }
  })
})

describe('SolidAxleVehicle', () => {
  it('has its mass applied before the first step', () => {
    const sim = createSolid(createWorld(), 1.2)
    expect(sim.chassis.mass()).toBeCloseTo(VEHICLES.solidAxle.spec.mass)
    for (const axle of sim.axles) expect(axle.mass()).toBeCloseTo((VEHICLES.solidAxle.spec as SolidAxleSpec).axleMass)
  })

  it('articulates: front axle follows a 25 cm block under the front-left wheel', () => {
    const world = createWorld()
    const block = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-0.875, 0.125, -1.45))
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.125, 0.4), block)
    const sim = createSolid(world, 1.5)
    run(world, sim, 4)
    // The rigid frame rolls about halfway: front axle left-up, rear axle right-up relative to it,
    // the cross-axle articulation adding up to the block's tilt ≈ atan(0.25 / 1.75).
    expect(sim.articulation[0]).toBeGreaterThan(0.04)
    expect(sim.articulation[1]).toBeLessThan(-0.03)
    expect(sim.articulation[0] - sim.articulation[1]).toBeGreaterThan(0.1)
    for (const s of sim.wheelStates) expect(s.inContact).toBe(true)
    // Locked axes: the axle never slides fore/aft against the chassis.
    const z = sim.chassis.translation().z - sim.axles[0].translation().z
    expect(z).toBeCloseTo(VEHICLES.solidAxle.spec.wheelBase / 2, 1)
  })

  it('settles upright with springs at the static sag and even loads', () => {
    const world = createWorld()
    const sim = createSolid(world, 1.2)
    run(world, sim, 4)
    const { spec, tuning } = VEHICLES.solidAxle
    const staticLoad = ((spec.mass + 2 * (spec as SolidAxleSpec).axleMass) * G) / 4
    for (const s of sim.wheelStates) {
      expect(s.inContact).toBe(true)
      expect(Math.abs(s.suspensionLength - (tuning.restLength - G / (4 * tuning.stiffness)))).toBeLessThan(0.03)
      expect(s.load / staticLoad).toBeGreaterThan(0.85)
      expect(s.load / staticLoad).toBeLessThan(1.15)
    }
    expect(Math.abs(sim.articulation[0])).toBeLessThan(0.01)
    const y0 = sim.chassis.translation().y
    run(world, sim, 1)
    expect(Math.abs(sim.chassis.translation().y - y0)).toBeLessThan(0.005)
  })

  it('drives forward (-Z) and turns right with positive steer', () => {
    const world = createWorld()
    const sim = createSolid(world)
    run(world, sim, 2)
    run(world, sim, 3, { throttle: 1, steer: 0, handbrake: false })
    expect(sim.forwardSpeed()).toBeGreaterThan(5)
    expect(sim.chassis.translation().z).toBeLessThan(-5)
    const x0 = sim.chassis.translation().x
    run(world, sim, 1.5, { throttle: 1, steer: 1, handbrake: false })
    expect(sim.chassis.translation().x).toBeGreaterThan(x0 + 1)
  })

  it('holds still on a 20° slope with the parking brake', () => {
    const world = createWorld((20 * Math.PI) / 180)
    const sim = createSolid(world, 1.0)
    const parked = { throttle: 0, steer: 0, handbrake: true }
    run(world, sim, 3, parked)
    const p0 = sim.chassis.translation()
    run(world, sim, 3, parked)
    const p1 = sim.chassis.translation()
    expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeLessThan(0.05)
  })
})

describe('ride', () => {
  const DEG = Math.PI / 180
  type Make = (w: ReturnType<typeof createWorld>) => VehicleSim
  const VEHICLE_MAKERS: [keyof typeof VEHICLES, Make][] = [
    ['independent', (w) => createIndependent(w)],
    ['solidAxle', (w) => createSolid(w)],
  ]
  const ride = (id: keyof typeof VEHICLES, make: Make) => {
    let world = createWorld()
    let sim = make(world)
    run(world, sim, 2, IDLE, id)
    run(world, sim, 3, { throttle: 0.6, steer: 0, handbrake: false }, id)
    const corner = measureRide(world, sim, VEHICLES[id].tuning, 3, { throttle: 0.3, steer: 0.7, handbrake: false })
    run(world, sim, 1, { throttle: 1, steer: 0, handbrake: false }, id)
    const brake = measureRide(world, sim, VEHICLES[id].tuning, 2, { throttle: -1, steer: 0, handbrake: false })
    world = createBumpyWorld()
    sim = make(world)
    run(world, sim, 2, IDLE, id)
    const bumps = measureRide(world, sim, VEHICLES[id].tuning, 7, { throttle: 0.5, steer: 0, handbrake: false })
    return { corner, brake, bumps }
  }

  // The body must visibly lean, dive and squat (a flat body reads as fake), yet stay controlled.
  it.each(VEHICLE_MAKERS)('%s body leans 2-7° in a turn and dives 1.5-6° under braking', (id, make) => {
    const r = ride(id, make)
    expect(r.corner.maxRoll).toBeGreaterThan(2 * DEG)
    expect(r.corner.maxRoll).toBeLessThan(7 * DEG)
    expect(r.brake.maxPitch).toBeGreaterThan(1.5 * DEG)
    expect(r.brake.maxPitch).toBeLessThan(6 * DEG)
  })

  it('both suspensions ride alike: solid axle within 1.5° of the independent in turns, 1.3x on a washboard', () => {
    const solid = ride('solidAxle', VEHICLE_MAKERS[1]![1])
    const independent = ride('independent', VEHICLE_MAKERS[0]![1])
    expect(Math.abs(solid.corner.maxRoll - independent.corner.maxRoll)).toBeLessThan(1.5 * DEG)
    expect(solid.bumps.rollRate).toBeLessThan(independent.bumps.rollRate * 1.3)
    expect(solid.bumps.maxRoll).toBeLessThan(independent.bumps.maxRoll * 1.3)
  })
})
