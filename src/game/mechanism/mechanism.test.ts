import { describe, expect, it } from 'vitest'
import { turnAboutX } from './hinge'
import { RAM_OVERLAP, ramReaches, ramStageOffset } from './ram'
import { Tailgate, type TailgateSpec } from './tailgate'
import { Tipper, bedPoint, gatePoint, type TipperSpec } from './tipper'

const DT = 1 / 60
const gateSpec: TailgateSpec = { body: 1, hinge: { y: 1, z: 2, radius: 0.03 }, maxOpen: 1.2, latchAngle: 0.05 }
const spec: TipperSpec = {
  body: [0],
  hinge: { y: 0, z: 2, radius: 0.05 },
  maxAngle: 0.8,
  raiseRate: 0.1,
  lowerRate: 0.15,
  accel: 0.2,
  ram: { base: { x: 0, y: -0.2, z: -2 }, rod: { x: 0, y: 1, z: -1.9 }, stages: 4, radius: 0.1, step: 0.015 },
  gate: gateSpec,
}

const run = (t: Tipper, input: number, seconds: number, powered = true, g = { y: -1, z: 0 }): void => {
  for (let s = 0; s < seconds; s += DT) {
    t.step(input, powered, DT)
    t.gate?.step(t.angle, g.y, g.z, DT)
  }
}

describe('turnAboutX', () => {
  it('lifts what lies ahead of the hinge, the hinge itself fixed, distances kept', () => {
    const hinge = { y: 0.5, z: 3 }
    const front = turnAboutX(hinge, 0.5, { x: 1, y: 0.5, z: -1 }, { x: 0, y: 0, z: 0 })
    expect(front.y).toBeGreaterThan(0.5)
    expect(front.x).toBe(1)
    expect(Math.hypot(front.y - 0.5, front.z - 3)).toBeCloseTo(4, 9)
    const pin = turnAboutX(hinge, 0.5, { x: 0, y: 0.5, z: 3 }, { x: 0, y: 0, z: 0 })
    expect(pin.y).toBeCloseTo(0.5, 12)
    expect(pin.z).toBeCloseTo(3, 12)
  })
})

describe('ram', () => {
  it('slides every tube out alike, and reaches only with its tubes still overlapping', () => {
    expect(ramStageOffset(1, 4, 4)).toBeCloseTo(1, 12)
    expect(ramStageOffset(1, 0.9, 4)).toBe(0)
    expect(ramReaches(1, 1 + 3 * (1 - RAM_OVERLAP), 4)).toBe(true)
    expect(ramReaches(1, 1 + 3 * (1 - RAM_OVERLAP) + 0.01, 4)).toBe(false)
  })
})

describe('Tipper', () => {
  it('raises at its rate, eases into the top stop and holds there', () => {
    const t = new Tipper(spec)
    run(t, 1, 3)
    expect(t.rate).toBeCloseTo(spec.raiseRate, 6)
    // 0.8 rad at 0.1 rad/s, plus easing in and out.
    run(t, 1, 4)
    expect(t.angle).toBeGreaterThan(0.6)
    expect(t.angle).toBeLessThan(spec.maxAngle)
    run(t, 1, 3)
    expect(t.angle).toBe(spec.maxAngle)
    expect(t.rate).toBe(0)
  })

  it('slows down before a stop: no faster than the ramp can stop', () => {
    const t = new Tipper(spec)
    for (let s = 0; s < 20; s += DT) {
      const before = t.angle
      t.step(1, true, DT)
      expect(t.rate).toBeLessThanOrEqual(Math.sqrt(2 * spec.accel * (spec.maxAngle - before)) + 1e-9)
    }
  })

  it('holds where it is let go or without the engine, and lowers back down', () => {
    const t = new Tipper(spec)
    run(t, 1, 4)
    run(t, 0, 2)
    const held = t.angle
    run(t, 0, 2)
    expect(t.angle).toBe(held)
    run(t, -1, 5, false)
    expect(t.angle).toBe(held)
    run(t, -1, 20)
    expect(t.angle).toBe(0)
  })

  it('places the bed and its gate about their hinges', () => {
    const out = { x: 0, y: 0, z: 0 }
    expect(bedPoint(spec, 0.8, { x: 0, y: 0, z: 0 }, out).y).toBeCloseTo(2 * Math.sin(0.8), 9)
    // Gate swung plumb under a bed tipped 0.5: its bottom right under its hinge.
    const hinge = gatePoint(spec, 0.5, 0.5, { x: 0, y: 1, z: 2 }, { x: 0, y: 0, z: 0 })
    const bottom = gatePoint(spec, 0.5, 0.5, { x: 0, y: 0.2, z: 2 }, { x: 0, y: 0, z: 0 })
    expect(bottom.z).toBeCloseTo(hinge.z, 9)
    expect(hinge.y - bottom.y).toBeCloseTo(0.8, 9)
  })
})

describe('Tailgate', () => {
  it('stays latched while the bed is down, even on a slope', () => {
    const t = new Tipper(spec, 0.8)
    run(t, 0, 2, true, { y: -Math.cos(0.4), z: Math.sin(0.4) })
    expect(t.gate!.latched).toBe(true)
    expect(t.gate!.angle).toBe(0)
  })

  it('lets go as the bed lifts, hangs plumb, and latches again once down', () => {
    const t = new Tipper(spec, 0.8)
    run(t, 1, 12)
    const g = t.gate!
    expect(g.latched).toBe(false)
    run(t, 0, 5)
    expect(g.angle).toBeCloseTo(t.angle, 2)
    run(t, -1, 15)
    run(t, 0, 3)
    expect(t.angle).toBe(0)
    expect(g.latched).toBe(true)
    expect(g.angle).toBe(0)
  })

  it('never swings into the bed nor past its stop', () => {
    const g = new Tailgate(gateSpec, 0.8)
    for (let s = 0; s < 10; s += DT) {
      // A bed tipped past the gate's stop, shaken.
      g.step(1.5, -1, Math.sin(s * 8) * 0.5, DT)
      expect(g.angle).toBeGreaterThanOrEqual(0)
      expect(g.angle).toBeLessThanOrEqual(gateSpec.maxOpen)
    }
  })
})
