import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { bedPoint, distance, gatePoint, ramClosedLength, ramReaches, ramTubeRadius } from '@/game/mechanism'
import { VEHICLES, type BodyVolume } from './vehicleConfig'
import { createTipper, hasWorkMode } from './workMode'

const spec = VEHICLES.carrier.spec
const tipper = spec.tipper!
const bed = tipper.body.map((i) => spec.body[i]!)
const gate = spec.body[tipper.gate!.body]!
const top = (v: BodyVolume) => v.center.y + v.halfExtents.y
const bottom = (v: BodyVolume) => v.center.y - v.halfExtents.y
const corners = (v: BodyVolume): Vec3[] =>
  [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => ({ x: v.center.x + x * v.halfExtents.x, y: v.center.y + y * v.halfExtents.y, z: v.center.z + z * v.halfExtents.z }))))
const inside = (p: Vec3, v: BodyVolume, margin = 0) =>
  (['x', 'y', 'z'] as const).every((k) => Math.abs(p[k] - v.center[k]) < v.halfExtents[k] + margin)

describe('tracked carrier dump bed', () => {
  it('sits on the deck, hinged at its floor’s back edge', () => {
    const deck = spec.body[0]!
    for (const v of [...bed, gate]) expect(bottom(v)).toBeGreaterThanOrEqual(top(deck) - 1e-9)
    const floor = bed[0]!
    expect(tipper.hinge.y).toBeCloseTo(bottom(floor), 9)
    expect(tipper.hinge.z).toBeCloseTo(floor.center.z + floor.halfExtents.z, 9)
  })

  it('holds the load bay between its floor, sides, headboard and gate', () => {
    const bay = spec.cargo!
    const [floor, left, right, head] = bed as [BodyVolume, BodyVolume, BodyVolume, BodyVolume]
    expect(bay.center.y - bay.halfExtents.y).toBeGreaterThanOrEqual(top(floor) - 1e-9)
    expect(bay.center.x - bay.halfExtents.x).toBeGreaterThanOrEqual(left.center.x + left.halfExtents.x - 1e-9)
    expect(bay.center.x + bay.halfExtents.x).toBeLessThanOrEqual(right.center.x - right.halfExtents.x + 1e-9)
    expect(bay.center.z - bay.halfExtents.z).toBeGreaterThanOrEqual(head.center.z + head.halfExtents.z - 1e-9)
    expect(bay.center.z + bay.halfExtents.z).toBeLessThanOrEqual(gate.center.z - gate.halfExtents.z + 1e-9)
  })

  it('has a ram that reaches full tip, its tubes still overlapping', () => {
    const closed = ramClosedLength(tipper.ram)
    const full = distance(tipper.ram.base, bedPoint(tipper, tipper.maxAngle, tipper.ram.rod, { x: 0, y: 0, z: 0 }))
    expect(ramReaches(closed, full, tipper.ram.stages)).toBe(true)
    expect(ramTubeRadius(tipper.ram, tipper.ram.stages - 1)).toBeGreaterThan(0.03)
  })

  it('lies under the floor, between the frame and the bed, and never runs through either', () => {
    const { base, rod, radius } = tipper.ram
    const tippedIds = new Set([...tipper.body, tipper.gate!.body])
    const frame = spec.body.filter((_, i) => !tippedIds.has(i))
    const deck = spec.body[0]!
    const floor = bed[0]!
    // Closed: the barrel's whole girth between the deck's top and the floor's underside.
    for (const p of [base, rod]) {
      expect(p.y - radius).toBeGreaterThanOrEqual(top(deck))
      expect(p.y + radius).toBeLessThanOrEqual(bottom(floor))
    }
    for (let a = 0; a <= tipper.maxAngle + 1e-9; a += tipper.maxAngle / 10) {
      const end = bedPoint(tipper, a, rod, { x: 0, y: 0, z: 0 })
      for (let s = 0; s <= 1; s += 0.05) {
        const p = { x: base.x + (end.x - base.x) * s, y: base.y + (end.y - base.y) * s, z: base.z + (end.z - base.z) * s }
        for (const v of frame) expect(inside(p, v, radius)).toBe(false)
        // In each bed volume's own frame: untipped about the hinge.
        const local = bedPoint(tipper, -a, p, { x: 0, y: 0, z: 0 })
        for (const v of bed) expect(inside(local, v, radius)).toBe(false)
      }
    }
  })

  it('is a single-stage ram, as on tracked dumpers', () => {
    expect(tipper.ram.stages).toBe(2)
  })

  it('stays over the chassis’ underside fully tipped, its gate hanging plumb', () => {
    const out = { x: 0, y: 0, z: 0 }
    for (const v of bed) for (const c of corners(v)) expect(bedPoint(tipper, tipper.maxAngle, c, out).y).toBeGreaterThan(0)
    for (const c of corners(gate)) expect(gatePoint(tipper, tipper.maxAngle, tipper.maxAngle, c, out).y).toBeGreaterThan(0)
    expect(tipper.maxAngle).toBeLessThan(tipper.gate!.maxOpen)
  })

  it('tips fully in about 12 s and its gate lets go as it lifts', () => {
    const t = createTipper(spec)!
    const dt = 1 / 60
    let time = 0
    while (t.angle < tipper.maxAngle && time < 30) {
      t.step(1, true, dt)
      t.gate!.step(t.angle, -1, 0, dt)
      time += dt
    }
    expect(time).toBeGreaterThan(10)
    expect(time).toBeLessThan(14)
    expect(t.gate!.latched).toBe(false)
    expect(t.gate!.angle).toBeGreaterThan(0.5)
  })

  it('switches into work mode, as the excavator does; a car does not', () => {
    expect(hasWorkMode(spec)).toBe(true)
    expect(hasWorkMode(VEHICLES.excavator.spec)).toBe(true)
    expect(hasWorkMode(VEHICLES.sedan.spec)).toBe(false)
  })
})
