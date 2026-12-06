import { describe, expect, it } from 'vitest'
import { DEFAULT_HELD_SWAY, createHeldSway, updateHeldSway } from './heldSway'

const run = (frames: number, speed: number, yawRate = 0, pitchRate = 0) => {
  const s = createHeldSway()
  for (let i = 0; i < frames; i++) updateHeldSway(s, 1 / 60, speed, yawRate, pitchRate)
  return s
}

describe('updateHeldSway', () => {
  it('holds still when standing and not looking around', () => {
    const s = run(120, 0)
    expect(s.x).toBe(0)
    expect(s.y).toBeCloseTo(0)
    expect(s.yaw).toBe(0)
    expect(s.pitch).toBe(0)
  })

  it('swings within its range while running', () => {
    const s = createHeldSway()
    let maxX = 0
    for (let i = 0; i < 300; i++) {
      updateHeldSway(s, 1 / 60, DEFAULT_HELD_SWAY.runSpeed, 0, 0)
      maxX = Math.max(maxX, Math.abs(s.x))
    }
    expect(maxX).toBeGreaterThan(DEFAULT_HELD_SWAY.swingX * 0.8)
    expect(maxX).toBeLessThanOrEqual(DEFAULT_HELD_SWAY.swingX)
  })

  it('trails the look, capped', () => {
    const left = run(120, 0, 2, 1)
    expect(left.yaw).toBeLessThan(0)
    expect(left.pitch).toBeLessThan(0)
    expect(run(120, 0, 100).yaw).toBeCloseTo(-DEFAULT_HELD_SWAY.maxLag)
  })
})
