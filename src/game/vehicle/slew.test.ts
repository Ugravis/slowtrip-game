import { describe, expect, it } from 'vitest'
import { Slew, partOnHouse, swingRingOf, volumeOnHouse } from './slew'
import { VEHICLES } from './vehicleConfig'
import { buildTrackDriveLayout } from './trackDriveLayout'
import type { TrackedSpec } from './vehicleConfig'

const ring = { y: 0, radius: 0.6, height: 0.17, rate: 1, accel: 0.5, brake: 2 }
const DT = 1 / 60

const run = (s: Slew, input: number, seconds: number, powered = true): void => {
  for (let t = 0; t < seconds; t += DT) s.step(input, powered, DT)
}

describe('Slew', () => {
  it('eases up to its top rate, then brakes to a stop', () => {
    const s = new Slew(ring)
    run(s, 1, 1)
    expect(s.rate).toBeCloseTo(0.5, 1)
    run(s, 1, 2)
    expect(s.rate).toBeCloseTo(1, 5)
    const before = s.angle
    run(s, 0, 3)
    expect(s.rate).toBe(0)
    // Braking from 1 rad/s at 2 rad/s² covers 0.25 rad.
    expect(s.angle - before).toBeCloseTo(0.25, 1)
  })

  it('stays still without power and wraps within ±π', () => {
    const s = new Slew(ring)
    run(s, 1, 1, false)
    expect(s.angle).toBe(0)
    run(s, -1, 10)
    expect(Math.abs(s.angle)).toBeLessThanOrEqual(Math.PI)
    expect(s.rate).toBeLessThan(0)
  })
})

describe('excavator house', () => {
  const spec = VEHICLES.excavator.spec as TrackedSpec
  const r = swingRingOf(spec)!

  it('turns the deck, hood, counterweight, cab and tanks, not the car body', () => {
    expect(spec.body.map((v) => volumeOnHouse(r, v))).toEqual([false, true, true, true, true, true, true])
  })

  it('turns the pump and the upper hoses, not the travel motors', () => {
    const parts = buildTrackDriveLayout(spec)
    const house = parts.filter((p) => partOnHouse(r, p))
    expect(house.some((p) => p.layer === 'engine')).toBe(true)
    expect(parts.filter((p) => p.layer === 'engine' && !partOnHouse(r, p))).toHaveLength(2)
  })

  it('has no slewing ring on wheeled vehicles', () => {
    expect(swingRingOf(VEHICLES.solidAxle.spec)).toBeNull()
  })
})
