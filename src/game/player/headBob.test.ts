import { describe, expect, it } from 'vitest'
import { DEFAULT_HEAD_BOB, createHeadBob, updateHeadBob, type HeadBobOffset } from './headBob'

const DT = 1 / 60

/** Runs `seconds` at a steady speed and returns the largest offsets seen in the last second. */
const run = (speed: number, seconds = 3, crouched = false) => {
  const bob = createHeadBob()
  const out: HeadBobOffset = { x: 0, y: 0, roll: 0, fov: 0 }
  const peak = { y: 0, x: 0, roll: 0 }
  for (let t = 0; t < seconds; t += DT) {
    updateHeadBob(bob, out, DT, speed, 0, 0, true, crouched)
    if (t < seconds - 1) continue
    peak.y = Math.min(peak.y, out.y)
    peak.x = Math.max(peak.x, Math.abs(out.x))
    peak.roll = Math.max(peak.roll, Math.abs(out.roll))
  }
  return { peak, out }
}

describe('updateHeadBob', () => {
  it('stays still standing', () => {
    const { peak } = run(0)
    expect(peak.y).toBeCloseTo(0, 5)
    expect(peak.x).toBeCloseTo(0, 5)
  })

  it('bobs faintly walking, a little more running, without rolling', () => {
    const walk = run(3.4).peak
    const sprint = run(8).peak
    expect(-walk.y).toBeGreaterThan(0.005)
    expect(-walk.y).toBeLessThan(0.015)
    expect(-sprint.y).toBeGreaterThan(-walk.y * 1.8)
    expect(-sprint.y).toBeLessThan(0.03)
    expect(sprint.roll).toBe(0)
  })

  it('widens the view sprinting only', () => {
    expect(run(3.4).out.fov).toBe(0)
    expect(run(8).out.fov).toBeCloseTo(DEFAULT_HEAD_BOB.fovKick, 1)
  })

  it('leans into sideways moves, a little', () => {
    const bob = createHeadBob()
    const out: HeadBobOffset = { x: 0, y: 0, roll: 0, fov: 0 }
    for (let i = 0; i < 120; i++) updateHeadBob(bob, out, DT, 3.4, 3.4, 0, true, false)
    // Moving right rolls the view clockwise (negative roll), under a degree.
    expect(out.roll).toBeLessThan(0)
    expect(Math.abs(out.roll)).toBeLessThanOrEqual(DEFAULT_HEAD_BOB.leanMax)
  })

  it('lowers the eye crouched', () => {
    const { out } = run(0, 2, true)
    expect(out.y).toBeCloseTo(-DEFAULT_HEAD_BOB.crouchDrop, 2)
  })

  it('dips on landing and comes back', () => {
    const bob = createHeadBob()
    const out: HeadBobOffset = { x: 0, y: 0, roll: 0, fov: 0 }
    updateHeadBob(bob, out, DT, 0, 0, -6, false, false)
    let low = 0
    for (let i = 0; i < 120; i++) low = Math.min(low, updateHeadBob(bob, out, DT, 0, 0, 0, true, false).y)
    expect(low).toBeLessThan(-0.02)
    expect(Math.abs(out.y)).toBeLessThan(0.002)
  })
})
