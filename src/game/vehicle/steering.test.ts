import { describe, expect, it } from 'vitest'
import { REAR_STEER_LOCK_SPEED, Steering, ackermannAngle, fixedTurnCenter } from './steering'
import { VEHICLES, buildWheelSpecs, type VehicleId } from './vehicleConfig'

const LEAD = 0.4
const DT = 1 / 60

const steering = (id: VehicleId) => {
  const spec = VEHICLES[id].spec
  return { spec, wheels: buildWheelSpecs(spec), sim: new Steering(spec, buildWheelSpecs(spec)) }
}

/** Steps long enough for rear steering to settle. */
const settle = (s: Steering, rearSteer: boolean, speed = 0) => {
  for (let i = 0; i < 300; i++) s.update(LEAD, rearSteer, speed, DT)
}

/**
 * Turning center implied by each steered wheel: the intersection of its axle
 * line with the centerline-perpendicular through `center`. All must agree.
 */
const impliedRadii = (id: VehicleId, s: Steering, center: number) => {
  const { spec, wheels } = steering(id)
  return wheels
    .map((w, i) => ({ x: (w.side * spec.track) / 2, z: spec.axles[w.axle]!.z, a: s.angles[i]! }))
    .filter((w) => w.a !== 0)
    .map((w) => w.x + (center - w.z) / Math.tan(w.a))
}

describe('ackermannAngle', () => {
  it('straight ahead without curvature', () => {
    expect(ackermannAngle(0, 2, 1, -2)).toBe(0)
  })

  it('turns the inner wheel more than the outer', () => {
    const inner = ackermannAngle(0.1, 1.5, 0.8, -1.5)
    const outer = ackermannAngle(0.1, 1.5, -0.8, -1.5)
    expect(inner).toBeGreaterThan(outer)
    expect(outer).toBeGreaterThan(0)
  })

  it('counter-steers behind the turning center', () => {
    expect(ackermannAngle(0.1, 0.5, 0, 4)).toBeLessThan(0)
  })
})

describe('Steering', () => {
  it('single steered axle: every wheel shares one turning center', () => {
    const { spec, sim } = steering('independent')
    settle(sim, false)
    const radii = impliedRadii('independent', sim, fixedTurnCenter(spec))
    for (const r of radii) expect(r).toBeCloseTo(radii[0]!, 6)
  })

  it('10x10: the second front axle turns less, about one turning center', () => {
    const { spec, sim } = steering('military')
    settle(sim, false)
    const [l1, r1, l2, r2] = sim.angles
    expect(l2!).toBeLessThan(l1!)
    expect(r2!).toBeLessThan(r1!)
    expect(r1!).toBeGreaterThan(l1!)
    // Rear axles stay straight while rear steering is off.
    expect(sim.angles.slice(4).every((a) => a === 0)).toBe(true)
    const radii = impliedRadii('military', sim, fixedTurnCenter(spec))
    for (const r of radii) expect(r).toBeCloseTo(radii[0]!, 6)
  })

  it('10x10 rear steering: rear axles counter-steer, rearmost most, one tighter center', () => {
    const { spec, sim } = steering('military')
    settle(sim, false)
    const radiusOff = impliedRadii('military', sim, fixedTurnCenter(spec))[0]!
    settle(sim, true)
    expect(sim.engagement).toBeCloseTo(1, 3)
    const rear = [4, 6, 8].map((i) => sim.angles[i]!)
    expect(rear.every((a) => a < 0)).toBe(true)
    expect(Math.abs(rear[2]!)).toBeGreaterThan(Math.abs(rear[1]!))
    expect(Math.abs(rear[1]!)).toBeGreaterThan(Math.abs(rear[0]!))
    // Lead axle keeps the driver's angle; the turn tightens.
    const radii = impliedRadii('military', sim, spec.rearSteerCenter!)
    for (const r of radii) expect(r).toBeCloseTo(radii[0]!, 3)
    expect(radii[0]!).toBeLessThan(radiusOff * 0.8)
  })

  it('rear steering locks above the lock speed', () => {
    const { sim } = steering('military')
    settle(sim, true, REAR_STEER_LOCK_SPEED + 1)
    expect(sim.engagement).toBe(0)
    expect(sim.angles.slice(4).every((a) => a === 0)).toBe(true)
  })

  it('vehicles without rear steering ignore the toggle', () => {
    const { sim } = steering('truck')
    settle(sim, true)
    expect(sim.hasRearSteer).toBe(false)
    expect(sim.angles.slice(2).every((a) => a === 0)).toBe(true)
  })
})
