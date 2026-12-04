import { describe, expect, it } from 'vitest'
import { DEFAULT_CHASE_SETTINGS as S, angleDelta, createChaseState, easeBack, updateChase } from './chaseCamera'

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

  it('stays where the player holds it, still or not', () => {
    const s = createChaseState(0)
    const target = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 10 }
    updateChase(s, target, { yaw: 1, pitch: 0 }, S, flat, 1 / 60)
    for (let i = 0; i < 60 * 6; i++) updateChase(s, target, { yaw: 0, pitch: 0, held: true }, S, flat, 1 / 60)
    expect(s.orbitYaw).toBeCloseTo(1)
  })
})

describe('chase zoom', () => {
  it('pulls the camera away or in, within the limits', () => {
    const s = createChaseState(0)
    const target = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }
    updateChase(s, target, { yaw: 0, pitch: 0, zoom: Math.log(2) }, S, () => -100, 1 / 60)
    expect(s.distance).toBeCloseTo(S.distance * 2)
    updateChase(s, target, { yaw: 0, pitch: 0, zoom: 10 }, S, () => -100, 1 / 60)
    expect(s.distance).toBe(S.maxDistance)
    updateChase(s, target, { yaw: 0, pitch: 0, zoom: -10 }, S, () => -100, 1 / 60)
    expect(s.distance).toBe(S.minDistance)
    expect(Math.hypot(s.position.x - s.lookAt.x, s.position.y - s.lookAt.y, s.position.z - s.lookAt.z)).toBeCloseTo(S.minDistance)
  })
})

describe('easeBack', () => {
  it('swings smoothly back behind, at the starting zoom, then stops easing', () => {
    const s = createChaseState(0)
    const target = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }
    updateChase(s, target, { yaw: 1.5, pitch: 0.4, zoom: 0.8 }, S, () => -100, 1 / 60)
    easeBack(s, S.distance)
    updateChase(s, target, { yaw: 0, pitch: 0 }, S, () => -100, 1 / 60)
    // One frame in: on the way, not there.
    expect(s.orbitYaw).toBeGreaterThan(1)
    for (let i = 0; i < 60 * 5; i++) updateChase(s, target, { yaw: 0, pitch: 0 }, S, () => -100, 1 / 60)
    expect(s.orbitYaw).toBe(0)
    expect(s.distance).toBe(S.distance)
    expect(s.easeTo).toBeNull()
  })

  it('gives way to the player looking around', () => {
    const s = createChaseState(0)
    const target = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }
    s.orbitYaw = 1
    easeBack(s, S.distance)
    updateChase(s, target, { yaw: 0.1, pitch: 0 }, S, () => -100, 1 / 60)
    expect(s.easeTo).toBeNull()
  })
})
