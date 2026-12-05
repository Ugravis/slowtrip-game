import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { headingOf } from './attitude'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { REVERSE } from './gearbox'
import { mixTracks, trackForceCap } from './hydrostatic'
import { solveTrack } from './trackContact'
import { DT, IDLE, createFlatWorld, createTracked, run } from './testBench'
import { VEHICLES } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const T = VEHICLES.carrier.tuning
const SPEC = VEHICLES.carrier.spec
if (SPEC.kind !== 'tracked') throw new Error('spec')
const HYDRO = SPEC.hydrostatic
const LOW: DriveInput['drivetrain'] = { ...DEFAULT_DRIVETRAIN, lowRange: true }
const drive = (throttle: number, steer = 0, low = false): DriveInput => ({ throttle, steer, handbrake: false, drivetrain: low ? LOW : DEFAULT_DRIVETRAIN })

describe('mixTracks', () => {
  const mix = (t: number, s: number) => mixTracks(t, s, [0, 0])
  it('runs both belts with the throttle', () => {
    expect(mix(1, 0)).toEqual([1, 1])
    expect(mix(-0.5, 0)).toEqual([-0.5, -0.5])
  })
  it('slows the inner belt to turn, like a wheel', () => {
    const [l, r] = mix(1, 1)
    expect(l).toBe(1)
    expect(r).toBeGreaterThan(0)
    expect(r).toBeLessThan(0.5)
    // Backing up with the steer right swings the nose left, like a car: the left belt runs back faster.
    const [bl, br] = mix(-1, 1)
    expect(bl).toBeLessThan(br)
  })
  it('counter-rotates the belts at a standstill', () => {
    const [l, r] = mix(0, 1)
    expect(l).toBeGreaterThan(0)
    expect(r).toBeCloseTo(-l)
  })
})

describe('trackForceCap', () => {
  it('is the relief pressure at low speed, then the engine power', () => {
    expect(trackForceCap(HYDRO, false, 0)).toBeCloseTo(HYDRO.maxForce / 2)
    expect(trackForceCap(HYDRO, true, 0)).toBeCloseTo((HYDRO.maxForce * HYDRO.lowRangeRatio) / 2)
    expect(trackForceCap(HYDRO, false, 3)).toBeCloseTo(HYDRO.power / 2 / 3)
  })
})

describe('solveTrack', () => {
  const base = { load: 10000, vLong: 0, vLat: 0, gLong: 0, gLat: 0, belt: 0, cap: 1e6, massShare: 100, friction: 1, sideFriction: 0.6, rolling: 0, dt: DT }
  it('carries the contact at the belt speed', () => {
    const out = solveTrack({ ...base, belt: 0.5 })
    expect(out.longImpulse).toBeCloseTo(50)
    expect(out.slipping).toBe(false)
  })
  it('is bounded by the motor cap', () => {
    expect(solveTrack({ ...base, belt: 2, cap: 3000 }).longImpulse).toBeCloseTo(3000 * DT)
  })
  it('skids across sooner than it slips along', () => {
    const along = solveTrack({ ...base, belt: 1.5 })
    const across = solveTrack({ ...base, vLat: 1.5 })
    expect(along.skidding).toBe(false)
    expect(across.skidding).toBe(true)
    expect(Math.abs(across.latImpulse)).toBeCloseTo(0.6 * 10000 * DT)
  })
})

describe('TrackedVehicle', () => {
  it('settles level on its road wheels', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 3)
    const p = { ...sim.chassis.translation() }
    expect(sim.wheelStates.every((s) => s.inContact)).toBe(true)
    // Ground about 1 m under the chassis origin.
    expect(p.y).toBeGreaterThan(0.9)
    expect(p.y).toBeLessThan(1.1)
    run(world, sim, T, 1)
    expect(Math.abs(sim.chassis.translation().y - p.y)).toBeLessThan(0.001)
  })

  it('reaches its top speed, and half of it in low range', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 8, drive(1))
    expect(sim.forwardSpeed()).toBeGreaterThan(0.9 * HYDRO.maxSpeed)
    expect(sim.forwardSpeed()).toBeLessThan(1.02 * HYDRO.maxSpeed)
    run(world, sim, T, 6, drive(1, 0, true))
    expect(sim.forwardSpeed()).toBeCloseTo(HYDRO.maxSpeed / HYDRO.lowRangeRatio, 0)
  })

  it('stops when the stick is released, and backs up', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 5, drive(1))
    run(world, sim, T, 3, IDLE)
    expect(Math.abs(sim.forwardSpeed())).toBeLessThan(0.05)
    run(world, sim, T, 4, drive(-1))
    expect(sim.forwardSpeed()).toBeLessThan(-1)
    expect(sim.drivetrain.gearbox.gear).toBe(REVERSE)
  })

  it('pivots on the spot', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    const start = { ...sim.chassis.translation() }
    const h0 = headingOf(sim.chassis.rotation())
    run(world, sim, T, 3, drive(0, 1))
    const p = sim.chassis.translation()
    const turned = headingOf(sim.chassis.rotation()) - h0
    expect(Math.abs(turned)).toBeGreaterThan(0.5)
    expect(Math.hypot(p.x - start.x, p.z - start.z)).toBeLessThan(0.5)
    // Nose toward the steer: clockwise seen from above.
    const yaw = sim.chassis.angvel().y
    expect(yaw).toBeLessThan(0)
  })

  it('turns while driving', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 3, drive(1))
    const h0 = headingOf(sim.chassis.rotation())
    run(world, sim, T, 2, drive(1, 1))
    expect(Math.abs(headingOf(sim.chassis.rotation()) - h0)).toBeGreaterThan(0.3)
    expect(sim.forwardSpeed()).toBeGreaterThan(1)
  })

  it('holds still on a 25° slope with the stick released', () => {
    const world = createFlatWorld(0.44)
    const sim = createTracked(world, 2)
    run(world, sim, T, 4)
    const z0 = sim.chassis.translation().z
    run(world, sim, T, 4)
    expect(Math.abs(sim.chassis.translation().z - z0)).toBeLessThan(0.02)
  })

  it('climbs a 25° slope in low range', () => {
    // Nose-down toward -Z: drive backward up toward +Z? The world tilts the -Z side down, so face +Z.
    const world = createFlatWorld(-0.44)
    const sim = createTracked(world, 2)
    run(world, sim, T, 2)
    const z0 = sim.chassis.translation().z
    run(world, sim, T, 6, drive(1, 0, true))
    expect(z0 - sim.chassis.translation().z).toBeGreaterThan(3)
  })
})
