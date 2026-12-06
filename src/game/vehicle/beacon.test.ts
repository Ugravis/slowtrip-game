import { describe, expect, it } from 'vitest'
import { Beacon, beaconFlash } from './beacon'

describe('Beacon', () => {
  it('lights as the engine starts and goes dark as it stops', () => {
    const b = new Beacon()
    b.follow(false)
    expect(b.on).toBe(false)
    b.follow(true)
    expect(b.on).toBe(true)
    b.follow(false)
    expect(b.on).toBe(false)
  })

  it('keeps a manual switch until the engine changes state', () => {
    const b = new Beacon()
    b.follow(true)
    b.toggle()
    b.follow(true)
    expect(b.on).toBe(false)
    b.follow(false)
    b.toggle()
    b.follow(false)
    expect(b.on).toBe(true)
    b.follow(true)
    expect(b.on).toBe(true)
  })

  it('flashes only when the beam faces the viewer', () => {
    expect(beaconFlash(1, 1)).toBeCloseTo(1)
    expect(beaconFlash(1 + Math.PI / 2, 1)).toBeCloseTo(0)
    expect(beaconFlash(1 + Math.PI, 1)).toBe(0)
  })
})
