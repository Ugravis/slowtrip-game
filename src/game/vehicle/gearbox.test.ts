import { describe, expect, it } from 'vitest'
import { Gearbox, REVERSE, converterRpm, gearTopSpeed, pickGear, stallRpm, torqueFactor } from './gearbox'
import { VEHICLES } from './vehicleConfig'

const { spec, tuning: T } = VEHICLES.solidAxle
const G = spec.gearbox
const DT = 1 / 60

describe('gear ratios', () => {
  it('top gear reaches maxSpeed at the governed speed, low range divides it', () => {
    expect(gearTopSpeed(G.ratios.length - 1, G, T, false)).toBeCloseTo(T.maxSpeed)
    expect(gearTopSpeed(0, G, T, true)).toBeCloseTo(gearTopSpeed(0, G, T, false) / T.lowRangeRatio)
  })

  it('full torque on the plateau, none at the governed speed', () => {
    expect(torqueFactor(G.idleRpm, G)).toBe(1)
    expect(torqueFactor(G.peakRpm, G)).toBe(1)
    expect(torqueFactor(G.maxRpm, G)).toBe(0)
  })
})

describe('pickGear', () => {
  const at = (gear: number, rpmShare: number) => gearTopSpeed(gear, G, T, false) * rpmShare

  it('upshifts later at full throttle than at light throttle', () => {
    expect(pickGear(0, at(0, 0.6), 0.2, G, T, false)).toBe(1)
    expect(pickGear(0, at(0, 0.6), 1, G, T, false)).toBe(0)
    expect(pickGear(0, at(0, 0.9), 1, G, T, false)).toBe(1)
  })

  it('downshifts when the engine lugs, never into an over-rev', () => {
    expect(pickGear(2, at(2, 0.3), 1, G, T, false)).toBe(1)
    expect(pickGear(2, at(2, 0.5), 0.1, G, T, false)).toBe(2)
  })

  it('skips gears on a close-ratio box, one at a time on a wide one', () => {
    const M = VEHICLES.military.spec.gearbox
    const TM = VEHICLES.military.tuning
    expect(pickGear(0, gearTopSpeed(0, M, TM, false) * 0.86, 1, M, TM, false)).toBe(2)
    expect(pickGear(0, at(0, 0.86), 1, G, T, false)).toBe(1)
  })

  it('a full-throttle upshift does not call for a downshift right after', () => {
    for (let g = 0; g < G.ratios.length - 1; g++) expect(pickGear(g + 1, at(g, 0.86), 1, G, T, false)).toBe(g + 1)
  })
})

describe('torque converter', () => {
  it('held wheels: the engine settles at the stall speed, lower with less throttle', () => {
    expect(converterRpm(1, 0, G)).toBeCloseTo(stallRpm(G), -1)
    expect(converterRpm(0.5, 0, G)).toBeLessThan(stallRpm(G) * 0.8)
    expect(converterRpm(0, 0, G)).toBe(G.idleRpm)
  })

  it('rolling: the engine runs just above the wheels, and follows them up', () => {
    const fast = G.peakRpm * 0.9
    expect(converterRpm(1, fast, G)).toBeGreaterThan(fast)
    expect(converterRpm(1, fast, G)).toBeLessThan(fast / 0.85)
  })

  it('multiplies the torque against a wall, locks up once in sync', () => {
    const box = new Gearbox(G)
    for (let i = 0; i < 30; i++) box.update(1, 0, false, T, DT)
    expect(box.traction).toBeCloseTo(G.converterRatio, 1)
    expect(box.locked).toBe(false)
    const cruise = gearTopSpeed(0, G, T, false) * 0.7
    for (let i = 0; i < 30; i++) box.update(0.3, cruise, false, T, DT)
    expect(box.locked).toBe(true)
  })
})

describe('Gearbox', () => {
  it('climbs through every gear on a speed ramp, without hunting', () => {
    const box = new Gearbox(G)
    let shifts = 0
    let was = box.gear
    for (let v = 0; v <= T.maxSpeed * 0.95; v += 0.02) {
      box.update(1, v, false, T, DT)
      if (box.gear !== was) shifts++
      was = box.gear
    }
    expect(box.gear).toBe(G.ratios.length - 1)
    expect(shifts).toBe(G.ratios.length - 1)
  })

  it('reverse is selected only once nearly stopped', () => {
    const box = new Gearbox(G)
    box.update(-1, 5, false, T, DT)
    expect(box.gear).not.toBe(REVERSE)
    box.update(-1, 0.2, false, T, DT)
    expect(box.gear).toBe(REVERSE)
    // Nearly stalled: the converter multiplies the reverse gear's torque.
    expect(box.traction).toBeCloseTo(T.reverseRatio * G.converterRatio, 1)
  })

  it('the engine revs with the throttle at a standstill, within the governed speed', () => {
    const box = new Gearbox(G)
    for (let i = 0; i < 60; i++) box.update(1, 0, false, T, DT)
    expect(box.rpm).toBeGreaterThan(G.idleRpm)
    expect(box.rpm).toBeLessThan(G.peakRpm)
    for (let i = 0; i < 60; i++) box.update(1, T.maxSpeed * 2, false, T, DT)
    expect(box.rpm).toBeLessThanOrEqual(G.maxRpm)
  })
})
