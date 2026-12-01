import type { Anchor } from './anchors'

/** Segments of a strap around a round post. */
const ROUND_SEGMENTS = 16

/** 2D convex hull of flat [x, z] pairs, in order around it (Andrew's monotone chain). */
const hull2d = (pts: number[]): number[] => {
  const n = pts.length / 2
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => pts[2 * a]! - pts[2 * b]! || pts[2 * a + 1]! - pts[2 * b + 1]!)
  const cross = (o: number, a: number, b: number) =>
    (pts[2 * a]! - pts[2 * o]!) * (pts[2 * b + 1]! - pts[2 * o + 1]!) - (pts[2 * a + 1]! - pts[2 * o + 1]!) * (pts[2 * b]! - pts[2 * o]!)
  const chain: number[] = []
  for (const pass of [idx, [...idx].reverse()]) {
    const start = chain.length
    for (const i of pass) {
      while (chain.length >= start + 2 && cross(chain[chain.length - 2]!, chain[chain.length - 1]!, i) >= 0) chain.pop()
      chain.push(i)
    }
    chain.pop()
  }
  return chain.flatMap((i) => [pts[2 * i]!, pts[2 * i + 1]!])
}

/**
 * Horizontal section at height `y` of the convex hull of `points` (flat [x, y, z] triples): every
 * segment between two points that crosses `y` meets the plane inside the section, and its corners
 * are among them. Returns flat [x, z] pairs in order around it, or null when `y` misses.
 */
export const convexSection = (points: ArrayLike<number>, y: number): number[] | null => {
  const hits: number[] = []
  const n = points.length / 3
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const ya = points[3 * i + 1]!
      const yb = points[3 * j + 1]!
      if ((ya - y) * (yb - y) > 0 || ya === yb) continue
      const t = (y - ya) / (yb - ya)
      hits.push(points[3 * i]! + (points[3 * j]! - points[3 * i]!) * t, points[3 * i + 2]! + (points[3 * j + 2]! - points[3 * i + 2]!) * t)
    }
  }
  if (hits.length < 6) return null
  const ring = hull2d(hits)
  return ring.length >= 6 ? ring : null
}

/**
 * The strap's ring around `anchor`, `gap` meters off its surface: the outline pushed outward, or a
 * circle around a round post. Flat [x, z] pairs relative to the anchor's position, closed implicitly.
 */
export const strapRing = (anchor: Anchor, gap: number): number[] => {
  if (anchor.outline) {
    const o = anchor.outline
    const out: number[] = []
    for (let i = 0; i < o.length; i += 2) {
      const d = Math.hypot(o[i]!, o[i + 1]!) || 1
      const k = (d + gap) / d
      out.push(o[i]! * k, o[i + 1]! * k)
    }
    return out
  }
  const r = anchor.radius + gap
  return Array.from({ length: ROUND_SEGMENTS }, (_, i) => {
    const a = (i / ROUND_SEGMENTS) * Math.PI * 2
    return [Math.cos(a) * r, -Math.sin(a) * r]
  }).flat()
}
