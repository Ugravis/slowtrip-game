import { describe, expect, it } from 'vitest'
import type { InputFrame } from '@/game/input'
import { DEFAULT_WALK_SETTINGS, applyWalkMove, createWalkState, walkIntent } from './walkController'

const input = (patch: Partial<InputFrame> = {}): InputFrame => ({
  forward: 0,
  strafe: 0,
  vertical: 0,
  boost: false,
  use: false,
  winch: 0,
  ignition: false,
  crouch: false,
  lookYaw: 0,
  lookPitch: 0,
  zoom: 0,
  lookHeld: false,
  ...patch,
})

/** Steps on flat ground: the world allows every move, except below y = 0. */
const walk = (frame: InputFrame, seconds: number, dt = 1 / 60) => {
  const s = createWalkState({ x: 0, y: 0, z: 0 })
  s.grounded = true
  for (let t = 0; t < seconds; t += dt) {
    const desired = walkIntent(s, frame, DEFAULT_WALK_SETTINGS, dt)
    const allowed = { ...desired, y: Math.max(desired.y, -s.position.y) }
    applyWalkMove(s, desired, allowed, s.position.y + allowed.y <= 0, dt)
  }
  return s
}

describe('walkController', () => {
  it('walks forward (-Z) at walking speed', () => {
    const s = walk(input({ forward: 1 }), 2)
    expect(Math.hypot(s.velocity.x, s.velocity.z)).toBeCloseTo(DEFAULT_WALK_SETTINGS.walkSpeed, 2)
    expect(s.position.z).toBeLessThan(-2)
    expect(s.position.x).toBeCloseTo(0, 6)
  })

  it('sprints with boost', () => {
    const s = walk(input({ forward: 1, boost: true }), 2)
    expect(-s.velocity.z).toBeCloseTo(DEFAULT_WALK_SETTINGS.sprintSpeed, 2)
  })

  it('does not go faster diagonally', () => {
    const s = walk(input({ forward: 1, strafe: 1 }), 2)
    expect(Math.hypot(s.velocity.x, s.velocity.z)).toBeCloseTo(DEFAULT_WALK_SETTINGS.walkSpeed, 2)
  })

  it('jumps and lands back on the ground', () => {
    const s = createWalkState({ x: 0, y: 0, z: 0 })
    s.grounded = true
    const dt = 1 / 60
    let peak = 0
    for (let i = 0; i < 120; i++) {
      const desired = walkIntent(s, input({ vertical: i === 0 ? 1 : 0 }), DEFAULT_WALK_SETTINGS, dt)
      const allowed = { ...desired, y: Math.max(desired.y, -s.position.y) }
      applyWalkMove(s, desired, allowed, s.position.y + allowed.y <= 0, dt)
      peak = Math.max(peak, s.position.y)
    }
    const v = DEFAULT_WALK_SETTINGS.jumpSpeed
    expect(peak).toBeCloseTo((v * v) / (2 * DEFAULT_WALK_SETTINGS.gravity), 1)
    expect(s.position.y).toBe(0)
    expect(s.grounded).toBe(true)
  })

  it('falls faster than it rises: down from 30 m in about 1.6 s', () => {
    const s = createWalkState({ x: 0, y: 30, z: 0 })
    const dt = 1 / 60
    let t = 0
    while (s.position.y > 0 && t < 5) {
      const desired = walkIntent(s, input(), DEFAULT_WALK_SETTINGS, dt)
      const allowed = { ...desired, y: Math.max(desired.y, -s.position.y) }
      applyWalkMove(s, desired, allowed, s.position.y + allowed.y <= 0, dt)
      t += dt
    }
    const g = DEFAULT_WALK_SETTINGS.gravity * DEFAULT_WALK_SETTINGS.fallGravity
    expect(t).toBeCloseTo(Math.sqrt((2 * 30) / g), 1)
  })

  it('stops pushing into a wall', () => {
    const s = createWalkState({ x: 0, y: 0, z: 0 })
    s.grounded = true
    const dt = 1 / 60
    const desired = walkIntent(s, input({ forward: 1 }), DEFAULT_WALK_SETTINGS, dt)
    applyWalkMove(s, desired, { x: 0, y: 0, z: 0 }, true, dt)
    expect(s.velocity.z).toBe(0)
  })

  it('clamps the pitch', () => {
    const s = createWalkState({ x: 0, y: 0, z: 0 })
    walkIntent(s, input({ lookPitch: 10 }), DEFAULT_WALK_SETTINGS, 1 / 60)
    expect(s.pitch).toBeLessThan(Math.PI / 2)
  })
})
