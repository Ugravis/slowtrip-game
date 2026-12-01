import type { Vec3 } from '@/game/core/math'
import { MAX_BENDS, wrapOverGround, type GroundAt } from './cablePath'

/** Drawn pieces are at most this long, in meters: enough for a smooth sag. */
const PIECE = 0.75
/** Most points of a drawn cable. */
export const MAX_CABLE_POINTS = 64
/** Lowest a drawn point sits over the ground: the cable's drawn radius. */
const GROUND_GAP = 0.02

const bends: Vec3[] = Array.from({ length: MAX_BENDS }, () => ({ x: 0, y: 0, z: 0 }))
const arc = new Float64Array(MAX_CABLE_POINTS)

/**
 * Points of a cable to draw, `from` the fairlead to `end` on the anchor, with `length` of cable
 * out: the taut path over the ground, lowered by a parabolic sag that takes up the slack, and
 * kept above the ground everywhere it is sampled (a slack cable lies on it). Written into `out`
 * (at least MAX_CABLE_POINTS long); returns how many.
 */
export const cableShape = (from: Vec3, end: Vec3, length: number, groundAt: GroundAt | null, out: Vec3[]): number => {
  const nb = groundAt ? wrapOverGround(from, end, groundAt, bends) : 0
  // Taut path: from, bends, end. Its length, and how finely each span can be cut within the budget.
  let span = 0
  let pieces = 0
  let p = from
  for (let i = 0; i <= nb; i++) {
    const q = i < nb ? bends[i]! : end
    const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
    span += len
    pieces += Math.max(1, Math.ceil(len / PIECE))
    p = q
  }
  const fine = pieces + 1 <= Math.min(MAX_CABLE_POINTS, out.length)

  let n = 0
  let s = 0
  p = from
  const push = (x: number, y: number, z: number, at: number): void => {
    const o = out[n]!
    o.x = x
    o.y = y
    o.z = z
    arc[n++] = at
  }
  push(from.x, from.y, from.z, 0)
  for (let i = 0; i <= nb; i++) {
    const q = i < nb ? bends[i]! : end
    const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
    const k = fine ? Math.max(1, Math.ceil(len / PIECE)) : 1
    for (let j = 1; j <= k; j++) {
      const t = j / k
      push(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, p.z + (q.z - p.z) * t, s + len * t)
    }
    s += len
    p = q
  }

  // Slack: parabolic sag over the whole path (arc ≈ span + 8·sag² / 3·span), resting on the ground.
  const slack = Math.max(0, length - span)
  const sag = span > 1e-6 ? Math.min(Math.sqrt((3 * span * slack) / 8), span / 2) : 0
  for (let i = 1; i < n - 1; i++) {
    const o = out[i]!
    const t = arc[i]! / span
    o.y -= 4 * sag * t * (1 - t)
    if (groundAt) o.y = Math.max(o.y, groundAt(o.x, o.z) + GROUND_GAP)
  }
  return n
}
