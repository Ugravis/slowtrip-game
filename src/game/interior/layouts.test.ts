import { describe, expect, it } from 'vitest'
import { TRAILERS, type TrailerId } from '@/game/trailer'
import { VEHICLES, type VehicleId } from '@/game/vehicle'
import { BARE_MASS, FITOUT_LAYOUTS, layoutParts, layoutPlan, type LayoutHost } from './layouts'

const inside = (b: { center: { x: number; z: number }; size: { x: number; z: number } }, s: { min: { x: number; z: number }; max: { x: number; z: number } }) =>
  b.center.x - b.size.x / 2 >= s.min.x - 0.2 && b.center.x + b.size.x / 2 <= s.max.x + 0.2 && b.center.z - b.size.z / 2 >= s.min.z - 3 && b.center.z + b.size.z / 2 <= s.max.z + 0.2

describe('fit-out layouts', () => {
  it('weighs every layout in full, on top of the bare body', () => {
    for (const [host, layouts] of Object.entries(FITOUT_LAYOUTS)) {
      const spec = (host in VEHICLES ? VEHICLES[host as VehicleId] : TRAILERS[host as TrailerId]).spec
      expect(spec.mass).toBe(BARE_MASS[host as LayoutHost]! + layouts[0]!.mass)
      for (const l of layouts) expect(l.mass).toBeGreaterThan(0)
    }
  })

  it('always has a shower, a hob and a bed (or seats that fold into one)', () => {
    for (const layouts of Object.values(FITOUT_LAYOUTS))
      for (const l of layouts) {
        const parts = layoutParts(l)
        expect(parts, l.id).toContain('shower')
        expect(parts, l.id).toContain('kitchen')
        expect(parts.includes('bed') || parts.includes('convert'), l.id).toBe(true)
        expect(l.interior.fixtures?.some((f) => f.id === 'shower'), l.id).toBe(true)
      }
  })

  it('has unique ids, a hob switch the walker can reach, and furniture inside the room', () => {
    for (const layouts of Object.values(FITOUT_LAYOUTS)) {
      expect(new Set(layouts.map((l) => l.id)).size).toBe(layouts.length)
      for (const l of layouts) {
        expect(l.interior.switches?.some((s) => s.id === 'hob')).toBe(true)
        for (const f of l.interior.furniture) expect(inside(f, l.interior)).toBe(true)
        for (const o of l.interior.obstacles) expect(inside(o, l.interior)).toBe(true)
        expect(l.cargo.maxMass).toBeGreaterThan(0)
        expect(l.cargo.maxVolume).toBeGreaterThan(0)
      }
    }
  })

  it('leaves every door clear of obstacles', () => {
    for (const layouts of Object.values(FITOUT_LAYOUTS))
      for (const l of layouts)
        for (const o of l.interior.openings.filter((o) => o.walkThrough !== false)) {
          const mid = (o.from + o.to) / 2
          const x = o.wall === 'right' ? l.interior.max.x - 0.25 : l.interior.min.x + 0.25
          const hit = l.interior.obstacles.some((b) => Math.abs(b.center.x - x) < b.size.x / 2 && Math.abs(b.center.z - mid) < b.size.z / 2)
          expect(hit, `${l.id} ${o.id}`).toBe(false)
        }
  })

  it('swings every fixture door through clear floor', () => {
    for (const layouts of Object.values(FITOUT_LAYOUTS))
      for (const l of layouts)
        for (const f of l.interior.fixtures ?? []) {
          const len = Math.hypot(f.end.x - f.pivot.x, f.end.z - f.pivot.z)
          const closed = Math.atan2(-(f.end.z - f.pivot.z), f.end.x - f.pivot.x)
          // Obstacles the pivot touches are the cabin itself.
          const others = l.interior.obstacles.filter(
            (b) => !(Math.abs(f.pivot.x - b.center.x) <= b.size.x / 2 + 0.05 && Math.abs(f.pivot.z - b.center.z) <= b.size.z / 2 + 0.05),
          )
          for (let a = 0.2; a <= 1; a += 0.1)
            for (let r = 0.1; r <= len; r += 0.1) {
              const rot = closed + f.swing * a
              const x = f.pivot.x + Math.cos(rot) * r
              const z = f.pivot.z - Math.sin(rot) * r
              const hit = others.some((b) => Math.abs(x - b.center.x) < b.size.x / 2 - 0.02 && Math.abs(z - b.center.z) < b.size.z / 2 - 0.02)
              expect(hit, `${l.id} door at ${x.toFixed(2)},${z.toFixed(2)}`).toBe(false)
            }
        }
  })

  it('tags every piece of furniture, and every layout holds a different set of parts', () => {
    for (const layouts of Object.values(FITOUT_LAYOUTS)) {
      const sets = layouts.map((l) => layoutParts(l).sort().join())
      expect(new Set(sets).size).toBe(layouts.length)
      for (const l of layouts) for (const f of l.interior.furniture) expect(f.part, l.id).toBeTruthy()
    }
  })

  it('draws the plan with the front to the right', () => {
    const l = FITOUT_LAYOUTS.van4x4![0]!
    const plan = layoutPlan(l.interior)
    expect(plan.rects).toHaveLength(l.interior.furniture.length)
    // The kitchen (z 0.6) is nearer the front than the bed (z 2.4): further right in the plan.
    const x = (part: string) => plan.rects.find((r) => r.part === part)!.x
    expect(x('kitchen')).toBeGreaterThan(x('bed'))
    expect(plan.doors).toHaveLength(l.interior.openings.length)
  })
})
