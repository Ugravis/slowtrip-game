import { describe, expect, it } from 'vitest'
import { createCockpitLook, updateCockpitLook } from './cockpitCamera'

describe('cockpitCamera', () => {
  it('limits how far the head turns', () => {
    const l = createCockpitLook()
    updateCockpitLook(l, { yaw: 10, pitch: 10 }, 0, 1 / 60)
    expect(l.yaw).toBeLessThan(Math.PI)
    expect(l.pitch).toBeLessThan(Math.PI / 2)
  })

  it('faces the road again once driving, not when parked', () => {
    const parked = createCockpitLook()
    const driving = createCockpitLook()
    updateCockpitLook(parked, { yaw: 1, pitch: 0 }, 0, 1 / 60)
    updateCockpitLook(driving, { yaw: 1, pitch: 0 }, 0, 1 / 60)
    for (let i = 0; i < 600; i++) {
      updateCockpitLook(parked, { yaw: 0, pitch: 0 }, 0, 1 / 60)
      updateCockpitLook(driving, { yaw: 0, pitch: 0 }, 10, 1 / 60)
    }
    expect(parked.yaw).toBe(1)
    expect(Math.abs(driving.yaw)).toBeLessThan(0.01)
  })
})
