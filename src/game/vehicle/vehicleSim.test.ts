import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { REVERSE } from './gearbox'
import {
  G,
  IDLE,
  createBumpyWorld,
  createFlatWorld as createWorld,
  createIndependent,
  createSolid,
  createMilitary,
  createTruck,
  measureRide,
  run as runBench,
} from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, type SolidAxleSpec } from './vehicleConfig'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

beforeAll(async () => {
  await RAPIER.init()
})

const run = (
  world: ReturnType<typeof createWorld>,
  sim: VehicleSim,
  seconds: number,
  input: DriveInput = IDLE,
  id: keyof typeof VEHICLES = 'solidAxle',
  onStep?: () => void,
) => runBench(world, sim, VEHICLES[id].tuning, seconds, input, onStep)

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
    const block = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-0.875, 0.125, VEHICLES.solidAxle.spec.axles[0]!.z))
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.125, 0.4).setCollisionGroups(STATIC_COLLIDER_GROUPS), block)
    // Set down gently: dropped from high, the hard landing on the block leaves the frame roll wherever
    // the tire grip holds it.
    const sim = createSolid(world, 1.2)
    run(world, sim, 4)
    // The rigid frame rolls about halfway: front axle left-up, rear axle right-up relative to it,
    // the cross-axle articulation adding up to the block's tilt ≈ atan(0.25 / 1.75).
    const [front, rear] = sim.articulation as [number, number]
    expect(front).toBeGreaterThan(0.04)
    expect(rear).toBeLessThan(-0.03)
    expect(front - rear).toBeGreaterThan(0.1)
    for (const s of sim.wheelStates) expect(s.inContact).toBe(true)
    // Locked axes: the axle never slides fore/aft against the chassis.
    const z = sim.chassis.translation().z - sim.axles[0]!.translation().z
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
    expect(Math.abs(sim.articulation[0]!)).toBeLessThan(0.01)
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

describe('drivetrain', () => {
  const go = (drivetrain: Partial<typeof DEFAULT_DRIVETRAIN>): DriveInput => ({
    throttle: 1,
    steer: 0,
    handbrake: false,
    drivetrain: { ...DEFAULT_DRIVETRAIN, ...drivetrain },
  })

  it('2WD drives the rear only; all-wheel drive reaches the front', () => {
    const world = createWorld()
    const sim = createSolid(world)
    run(world, sim, 2)
    run(world, sim, 0.5, go({}))
    expect(sim.drivetrain.force.slice(0, 2)).toEqual([0, 0])
    expect(sim.drivetrain.force[2]).toBeGreaterThan(0)
    run(world, sim, 0.5, go({ allWheelDrive: true }))
    expect(sim.drivetrain.force[0]).toBeGreaterThan(0)
    expect(sim.drivetrain.driven).toEqual([true, true, true, true])
  })

  it('the automatic gearbox upshifts under way, drops back to 1st once stopped and selects reverse', () => {
    const world = createWorld()
    const sim = createSolid(world)
    run(world, sim, 2)
    run(world, sim, 6, go({}))
    expect(sim.drivetrain.gearbox.gear).toBeGreaterThan(1)
    run(world, sim, 6, { throttle: -1, steer: 0, handbrake: false })
    expect(sim.drivetrain.gearbox.gear).toBe(REVERSE)
    run(world, sim, 3, { throttle: 0, steer: 0, handbrake: true })
    run(world, sim, 0.1, go({}))
    expect(sim.drivetrain.gearbox.gear).toBe(0)
  })
})

describe('Truck (three solid axles)', () => {
  it('settles on its six wheels with even loads', () => {
    const world = createWorld()
    const sim = createTruck(world)
    run(world, sim, 4, IDLE, 'truck')
    const { spec } = VEHICLES.truck
    const staticLoad = ((spec.mass + 3 * (spec as SolidAxleSpec).axleMass) * G) / 6
    expect(sim.wheelStates).toHaveLength(6)
    for (const s of sim.wheelStates) {
      expect(s.inContact).toBe(true)
      expect(s.load / staticLoad).toBeGreaterThan(0.75)
      expect(s.load / staticLoad).toBeLessThan(1.25)
    }
  })

  it('tandem axles articulate independently over a block under one rear wheel', () => {
    const world = createWorld()
    const block = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-0.975, 0.125, 1.3))
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.125, 0.4).setCollisionGroups(STATIC_COLLIDER_GROUPS), block)
    const sim = createTruck(world, 1.6)
    run(world, sim, 4, IDLE, 'truck')
    const [, middle, rear] = sim.articulation as [number, number, number]
    expect(middle - rear).toBeGreaterThan(0.04)
    for (const s of sim.wheelStates) expect(s.inContact).toBe(true)
  })

  it('drives forward and turns right', () => {
    const world = createWorld()
    const sim = createTruck(world)
    run(world, sim, 2, IDLE, 'truck')
    run(world, sim, 4, { throttle: 1, steer: 0, handbrake: false }, 'truck')
    expect(sim.forwardSpeed()).toBeGreaterThan(5)
    const x0 = sim.chassis.translation().x
    run(world, sim, 1.5, { throttle: 1, steer: 1, handbrake: false }, 'truck')
    expect(sim.chassis.translation().x).toBeGreaterThan(x0 + 1)
  })
})

// Rapier stops a wheel sweep up to ~2 cm early, differently every step: read raw, the springs
// took it for motion and the independent 4x4 shivered at rest.
describe('at rest', () => {
  it.each([
    ['independent', (w: ReturnType<typeof createWorld>) => createIndependent(w)],
    ['solidAxle', (w: ReturnType<typeof createWorld>) => createSolid(w)],
    ['truck', (w: ReturnType<typeof createWorld>) => createTruck(w)],
    ['military', (w: ReturnType<typeof createWorld>) => createMilitary(w)],
  ] as const)('%s suspension holds still', (id, make) => {
    const world = createWorld()
    const sim = make(world)
    run(world, sim, 5, IDLE, id)
    let prev = sim.wheelStates.map((s) => s.suspensionLength)
    let maxStep = 0
    run(world, sim, 2, IDLE, id, () => {
      sim.wheelStates.forEach((s, i) => (maxStep = Math.max(maxStep, Math.abs(s.suspensionLength - prev[i]!))))
      prev = sim.wheelStates.map((s) => s.suspensionLength)
    })
    expect(maxStep).toBeLessThan(0.001)
  })

  // The grip only cancelled sliding speed: solver noise crept the vehicles across flat ground.
  it.each([
    ['independent', (w: ReturnType<typeof createWorld>) => createIndependent(w)],
    ['solidAxle', (w: ReturnType<typeof createWorld>) => createSolid(w)],
    ['truck', (w: ReturnType<typeof createWorld>) => createTruck(w)],
    ['military', (w: ReturnType<typeof createWorld>) => createMilitary(w)],
  ] as const)('%s stays put on flat ground, braked or not', (id, make) => {
    for (const handbrake of [false, true]) {
      const world = createWorld()
      const sim = make(world)
      const input = { throttle: 0, steer: 0, handbrake }
      run(world, sim, 3, input, id)
      const p0 = sim.chassis.translation()
      run(world, sim, 10, input, id)
      const p1 = sim.chassis.translation()
      expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeLessThan(0.005)
    }
  })
})

/** A wide step of height `h` whose face is at z = -6, across the path of a vehicle heading -Z from the origin. */
const stepWorld = (h: number) => {
  const world = createWorld()
  const step = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, h / 2, -16))
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, h / 2, 10).setCollisionGroups(STATIC_COLLIDER_GROUPS), step)
  return world
}

describe('steps', () => {
  const MAKERS = [
    ['independent', (w: ReturnType<typeof createWorld>) => createIndependent(w)],
    ['solidAxle', (w: ReturnType<typeof createWorld>) => createSolid(w)],
    ['truck', (w: ReturnType<typeof createWorld>) => createTruck(w)],
    ['military', (w: ReturnType<typeof createWorld>) => createMilitary(w)],
  ] as const
  const crawl = { throttle: 0.4, steer: 0, handbrake: false }

  // A ray under the hub popped the wheel onto the step in one frame and launched the body.
  it.each(MAKERS)('%s rolls up a 20 cm step without a jolt', (id, make) => {
    const world = stepWorld(0.2)
    const sim = make(world)
    run(world, sim, 1.5, IDLE, id)
    let maxVy = 0
    run(world, sim, 8, crawl, id, () => (maxVy = Math.max(maxVy, sim.chassis.linvel().y)))
    expect(sim.chassis.translation().z).toBeLessThan(-12)
    expect(maxVy).toBeLessThan(1)
  })

  // Taller than the wheel's axle: the tread stops against the face, never inside it.
  it.each(MAKERS)('%s stops against a wall above its axle at the tread', (id, make) => {
    const world = stepWorld(VEHICLES[id].spec.wheelRadius + 0.1)
    const sim = make(world)
    run(world, sim, 1.5, IDLE, id)
    let maxVy = 0
    run(world, sim, 8, crawl, id, () => (maxVy = Math.max(maxVy, sim.chassis.linvel().y)))
    const { spec } = VEHICLES[id]
    const treadFront = sim.chassis.translation().z + spec.axles[0]!.z - spec.wheelRadius
    expect(treadFront).toBeGreaterThan(-6.05)
    expect(treadFront).toBeLessThan(-5.7)
    expect(maxVy).toBeLessThan(1)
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
    // About 5 m/s into the turn (the converter's launch boost makes a lighter pedal enough).
    run(world, sim, 3, { throttle: 0.45, steer: 0, handbrake: false }, id)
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
