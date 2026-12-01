import { describe, expect, it } from 'vitest'
import { TOW_BRAKE, createTowDriver, driveTowed, type TowPull } from './towDriver'

const STRAIGHT = { x: 0, y: 0, z: 0, w: 1 }
const MAX_STEER = 0.6
const pull = (direction: { x: number; z: number }, mountZ: number, slack = 0, mountX = 0): TowPull => ({
  slack,
  direction: { x: direction.x, y: 0, z: direction.z },
  mount: { x: mountX, y: 0, z: mountZ },
})

describe('driveTowed', () => {
  it('pulled by the front from ahead-right, steers right; from ahead-left, left; full lock past it', () => {
    const d = createTowDriver()
    expect(driveTowed(d, pull({ x: 0.2, z: -1 }, -2.4), STRAIGHT, MAX_STEER, 3).steer).toBeCloseTo(Math.atan2(0.2, 1) / MAX_STEER)
    expect(driveTowed(d, pull({ x: -0.2, z: -1 }, -2.4), STRAIGHT, MAX_STEER, 3).steer).toBeLessThan(0)
    expect(driveTowed(d, pull({ x: 1, z: 0 }, -2.4), STRAIGHT, MAX_STEER, 3).steer).toBe(1)
  })

  it('pulled by the rear, backing up: steers its rear after the cable; from a side, straight', () => {
    const d = createTowDriver()
    expect(driveTowed(d, pull({ x: 0.2, z: 1 }, 2.4), STRAIGHT, MAX_STEER, -3).steer).toBeGreaterThan(0)
    expect(driveTowed(d, pull({ x: 1, z: 0.1 }, 0, 0, 0.98), STRAIGHT, MAX_STEER, 3).steer).toBe(0)
  })

  it('brakes against the motion as the cable slackens, progressively, never while still or taut', () => {
    const d = createTowDriver()
    const at = (slack: number, speed = 3) => driveTowed(d, pull({ x: 0, z: -1 }, -2.4, slack), STRAIGHT, MAX_STEER, speed).throttle
    expect(at(-0.05)).toBe(0)
    expect(at(0.3)).toBe(0)
    expect(-at(0.8)).toBeGreaterThan(0)
    expect(-at(0.8)).toBeLessThan(TOW_BRAKE)
    expect(at(2)).toBe(-TOW_BRAKE)
    expect(at(2, -3)).toBe(TOW_BRAKE)
    expect(at(2, 0.2)).toBe(0)
  })
})
