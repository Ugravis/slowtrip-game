import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { solveGrip, type GripInput } from './suspension'
import { DT, createFlatWorld, createIndependent, createSolid, run } from './testBench'
import { MAX_PRESSURE, MIN_PRESSURE, NOMINAL_PRESSURE, approachPressure, tireEffect } from './tirePressure'
import type { VehicleSim } from './types'
import { VEHICLES, type VehicleTuning } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const SAND = 0.9
const deg = (d: number) => (d * Math.PI) / 180

describe('tire pressure: effects', () => {
  it('is neutral at road pressure', () => {
    const fx = tireEffect(NOMINAL_PRESSURE)
    expect(fx.stiffness).toBeCloseTo(1)
    expect(fx.grip).toBeCloseTo(1)
    expect(fx.side).toBeCloseTo(1)
    expect(fx.rolling).toBe(0)
  })

  it('deflating trades rolling drag and steering response for grip and a softer, lower tire', () => {
    const road = tireEffect(NOMINAL_PRESSURE)
    const sand = tireEffect(SAND)
    expect(sand.grip).toBeGreaterThan(road.grip * 1.2)
    expect(sand.rolling).toBeGreaterThan(0.03)
    expect(sand.side).toBeLessThan(road.side)
    expect(sand.stiffness).toBeLessThan(0.6)
    expect(sand.deflection).toBeGreaterThan(road.deflection)
    expect(tireEffect(MAX_PRESSURE).grip).toBeLessThan(road.grip)
  })

  it('clamps out-of-range pressures', () => {
    expect(tireEffect(0)).toEqual(tireEffect(MIN_PRESSURE))
    expect(tireEffect(9)).toEqual(tireEffect(MAX_PRESSURE))
  })
})

describe('tire pressure: inflation system', () => {
  it('reaches the target gradually, deflating faster than inflating, and stops on it', () => {
    let p = NOMINAL_PRESSURE
    p = approachPressure(p, SAND, 1)
    expect(p).toBeCloseTo(NOMINAL_PRESSURE - 0.6)
    p = approachPressure(p, SAND, 10)
    expect(p).toBe(SAND)
    expect(approachPressure(SAND, NOMINAL_PRESSURE, 1)).toBeCloseTo(SAND + 0.3)
    expect(approachPressure(SAND, 99, 100)).toBe(MAX_PRESSURE)
  })
})

describe('tire pressure: rolling resistance', () => {
  const base: GripInput = {
    load: 5000,
    vLong: 5,
    vLat: 0,
    gLong: 0,
    gLat: 0,
    driveForce: 0,
    brake: 0,
    massShare: 500,
    frictionSlip: 1.3,
    sideFriction: 1,
    dt: DT,
  }

  it('drags a rolling wheel, never pushes a stopped one', () => {
    expect(solveGrip({ ...base, rolling: 0.05 }).longImpulse).toBeCloseTo(-0.05 * 5000 * DT)
    expect(solveGrip({ ...base, rolling: 0.05, driveForce: 1000 }).longImpulse).toBeCloseTo((1000 - 0.05 * 5000) * DT)
    const crawl = { ...base, vLong: 1e-4, rolling: 0.05, driveForce: 1000 }
    expect(solveGrip(crawl).longImpulse).toBeCloseTo(1000 * DT - 1e-4 * 500)
  })
})

describe('tire pressure: driving', () => {
  const settle = (sim: VehicleSim, tuning: VehicleTuning, world: RAPIER.World, pressure: number) =>
    run(world, sim, tuning, 4, { throttle: 0, steer: 0, handbrake: true, tirePressure: pressure })

  it.each([
    ['independent', createIndependent, VEHICLES.independent.tuning],
    ['solid axle', createSolid, VEHICLES.solidAxle.tuning],
  ] as const)('%s: deflated tires squash more and sit the body lower', (_, create, tuning) => {
    const height = (pressure: number) => {
      const world = createFlatWorld()
      const sim = create(world, 1.2)
      settle(sim, tuning, world, pressure)
      return { y: sim.chassis.translation().y, squash: sim.wheelStates[0]!.deflection, pressure: sim.tirePressure }
    }
    const road = height(NOMINAL_PRESSURE)
    const sand = height(SAND)
    expect(sand.pressure).toBe(SAND)
    expect(sand.squash).toBeGreaterThan(road.squash * 1.5)
    expect(road.y - sand.y).toBeGreaterThan(0.015)
  })

  it('rolling drag lowers the speed reached on sand pressure', () => {
    const speedAfter = (pressure: number) => {
      const { tuning } = VEHICLES.independent
      const world = createFlatWorld()
      const sim = createIndependent(world, 1.2)
      settle(sim, tuning, world, pressure)
      run(world, sim, tuning, 6, { throttle: 1, steer: 0, handbrake: false, tirePressure: pressure })
      return sim.forwardSpeed()
    }
    expect(speedAfter(SAND)).toBeLessThan(speedAfter(NOMINAL_PRESSURE) - 1)
  })

  // Grip needed: tan 26° = 0.49. Road pressure: 0.5, at the limit. Sand pressure: 0.5 · 1.29 = 0.65, less its rolling drag.
  // Spawned above the slope: spawned into it, the rear wheels used to be thrown out by the rim stop, and
  // that launch, not the grip, carried the vehicle up.
  it('sand pressure holds a 26° mud slope that road pressure slides back on', () => {
    const climb = (pressure: number) => {
      const tuning = { ...VEHICLES.solidAxle.tuning, frictionSlip: 0.5 }
      const world = createFlatWorld(deg(26))
      const sim = createSolid(world, 1.0, tuning)
      sim.resetPose({ x: 0, y: 1.6, z: 0 }, 0)
      // Parked with dry grip: the handbrake could not hold the vehicle on the mud.
      settle(sim, VEHICLES.solidAxle.tuning, world, pressure)
      const z0 = sim.chassis.translation().z
      const drivetrain = { ...DEFAULT_DRIVETRAIN, allWheelDrive: true, lowRange: true }
      run(world, sim, tuning, 6, { throttle: 1, steer: 0, handbrake: false, drivetrain, tirePressure: pressure })
      return z0 - sim.chassis.translation().z
    }
    expect(climb(NOMINAL_PRESSURE)).toBeLessThan(-0.5)
    expect(climb(SAND)).toBeGreaterThan(-0.2)
  })
})
