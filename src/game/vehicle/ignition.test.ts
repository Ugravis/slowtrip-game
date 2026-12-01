import { describe, expect, it } from 'vitest'
import { Ignition, crankDisplay, crankTimeFor } from './ignition'
import { VEHICLES, VEHICLE_IDS, totalMass } from './vehicleConfig'

const DT = 1 / 60
const CRANK_TIME = 0.8

/** Holds the key for `seconds`, one step at a time. */
const hold = (ig: Ignition, seconds: number, fuel = true): void => {
  for (let t = 0; t < seconds - 1e-9; t += DT) ig.update(true, fuel, DT)
}

describe('Ignition', () => {
  it('starts after the key is held for the crank time', () => {
    const ig = new Ignition(CRANK_TIME)
    hold(ig, CRANK_TIME * 0.5)
    expect(ig.on).toBe(false)
    expect(ig.progress).toBeCloseTo(0.5, 1)
    hold(ig, CRANK_TIME * 0.6)
    expect(ig.on).toBe(true)
    expect(ig.progress).toBe(0)
  })

  it('starts the crank over when the key is released early', () => {
    const ig = new Ignition(CRANK_TIME)
    hold(ig, CRANK_TIME * 0.9)
    ig.update(false, true, DT)
    expect(ig.progress).toBe(0)
    hold(ig, CRANK_TIME * 0.5)
    expect(ig.on).toBe(false)
  })

  it('keeps running while the starting press is still held, stops on the next press', () => {
    const ig = new Ignition(CRANK_TIME)
    hold(ig, CRANK_TIME * 2)
    expect(ig.on).toBe(true)
    ig.update(false, true, DT)
    ig.update(true, true, DT)
    expect(ig.on).toBe(false)
    // Holding on after the stop does not crank again.
    hold(ig, CRANK_TIME * 2)
    expect(ig.on).toBe(false)
    expect(ig.progress).toBe(0)
  })

  it('cranks a dry tank without starting, then waits for the key to be released', () => {
    const ig = new Ignition(CRANK_TIME)
    hold(ig, CRANK_TIME * 3, false)
    expect(ig.on).toBe(false)
    expect(ig.progress).toBe(0)
    expect(ig.failed).toBe(true)
    ig.update(false, false, DT)
    expect(ig.failed).toBe(false)
  })

  it('stop() turns the engine off and a held key must be released first', () => {
    const ig = new Ignition(CRANK_TIME)
    hold(ig, CRANK_TIME * 1.1)
    ig.stop()
    expect(ig.on).toBe(false)
    hold(ig, CRANK_TIME * 2)
    expect(ig.on).toBe(false)
    ig.update(false, true, DT)
    hold(ig, CRANK_TIME * 1.1)
    expect(ig.on).toBe(true)
  })
})

describe('crankDisplay', () => {
  it('runs from 0 to 1 smoothly: never backward, no jump, not in a straight line', () => {
    expect(crankDisplay(0)).toBe(0)
    expect(crankDisplay(1)).toBe(1)
    let last = 0
    let offLine = 0
    for (let i = 1; i <= 100; i++) {
      const v = crankDisplay(i / 100)
      expect(v).toBeGreaterThanOrEqual(last)
      expect(v - last).toBeLessThan(0.02)
      offLine = Math.max(offLine, Math.abs(v - i / 100))
      last = v
    }
    expect(offLine).toBeGreaterThan(0.05)
  })
})

describe('crankTimeFor', () => {
  it('cranks heavier vehicles longer, between 0.6 s and 2 s', () => {
    const times = VEHICLE_IDS.map((id) => [totalMass(VEHICLES[id].spec), crankTimeFor(totalMass(VEHICLES[id].spec))] as const).sort((a, b) => a[0] - b[0])
    for (let i = 1; i < times.length; i++) expect(times[i]![1]).toBeGreaterThanOrEqual(times[i - 1]![1])
    expect(crankTimeFor(totalMass(VEHICLES.sedan.spec))).toBeCloseTo(0.6, 1)
    expect(crankTimeFor(totalMass(VEHICLES.military.spec))).toBeCloseTo(2, 1)
    expect(crankTimeFor(100)).toBe(0.6)
    expect(crankTimeFor(1e6)).toBe(2)
  })
})
