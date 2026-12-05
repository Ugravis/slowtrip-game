import { describe, expect, it } from 'vitest'
import { headingOf, toWorld, yawQuat } from '@/game/vehicle/attitude'
import { groundUnder, showroomMapping } from './showroom'

describe('showroom mapping', () => {
  it('puts the chassis over the origin, facing -Z, the floor at 0', () => {
    const chassis = { p: { x: 40, y: 1.2, z: -7 }, q: yawQuat(1.1) }
    const map = showroomMapping(chassis, 0.2)
    const c = map(chassis)
    expect(c.p.x).toBeCloseTo(0)
    expect(c.p.z).toBeCloseTo(0)
    expect(c.p.y).toBeCloseTo(1)
    expect(headingOf(c.q)).toBeCloseTo(0)
  })

  it('keeps the parts where they sit on the chassis', () => {
    const chassis = { p: { x: 5, y: 1, z: 5 }, q: yawQuat(-2) }
    const local = { x: 0.8, y: -0.4, z: 1.5 }
    const axle = { p: toWorld(chassis.p, chassis.q, local), q: chassis.q }
    const a = showroomMapping(chassis, 0)(axle)
    expect(a.p.x).toBeCloseTo(0.8)
    expect(a.p.y).toBeCloseTo(0.6)
    expect(a.p.z).toBeCloseTo(1.5)
  })

  it('finds the floor under the lowest hub', () => {
    expect(groundUnder([0.5, 0.42, 0.47], 0.4)).toBeCloseTo(0.02)
  })
})
