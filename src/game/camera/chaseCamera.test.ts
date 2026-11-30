import { describe, expect, it } from 'vitest'
import { DEFAULT_CHASE_SETTINGS as S, angleDelta, createChaseState, updateChase } from './chaseCamera'

const flat = () => 0
const NO_LOOK = { yaw: 0, pitch: 0 }

describe('angleDelta', () => {
  it('takes the short way around', () => {
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6)
    expect(angleDelta(0, 1)).toBeCloseTo(1)
  })
})

describe('updateChase', () => {
  it('sits behind a vehicle facing -Z', () => {
    const s = createChaseState(0)
    updateChase(s, { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }, NO_LOOK, S, flat, 1 / 60)
    expect(s.position.z).toBeGreaterThan(0)
    expect(s.position.x).toBeCloseTo(0)
  })

  it('never goes below the ground clearance', () => {
    const s = createChaseState(0)
    s.pitch = -0.15
    updateChase(s, { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }, NO_LOOK, S, () => 50, 1 / 60)
    expect(s.position.y).toBeCloseTo(50 + S.groundClearance)
  })

  it('swings back behind after the recenter delay while moving', () => {
    const s = createChaseState(0)
    const target = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 10 }
    updateChase(s, target, { yaw: 1, pitch: 0 }, S, flat, 1 / 60)
    for (let i = 0; i < 60 * 6; i++) updateChase(s, target, NO_LOOK, S, flat, 1 / 60)
    expect(Math.abs(s.orbitYaw)).toBeLessThan(0.05)
  })
})
