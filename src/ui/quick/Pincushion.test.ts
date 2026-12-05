import { describe, expect, it } from 'vitest'
import { pincushionPath } from './Pincushion'

const points = (d: string): number[][] => {
  const n = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const out: number[][] = []
  for (let i = 0; i < n.length; i += 2) out.push([n[i]!, n[i + 1]!])
  return out
}

describe('pincushionPath', () => {
  it('is symmetric about the panel center', () => {
    const w = 560
    const h = 340
    const pts = points(pincushionPath(w, h))
    const key = (p: number[]): string => `${p[0]!.toFixed(1)},${p[1]!.toFixed(1)}`
    const set = new Set(pts.map(key))
    for (const [x, y] of pts) {
      expect(set.has(key([w - x!, y!]))).toBe(true)
      expect(set.has(key([x!, h - y!]))).toBe(true)
    }
  })

  it('bows every edge inward, in proportion to its length', () => {
    const pts = points(pincushionPath(400, 200))
    // Control points of the edge curves sit inside the rectangle, off its edges.
    expect(pts).toContainEqual([200, 4])
    expect(pts).toContainEqual([398, 100])
  })
})
