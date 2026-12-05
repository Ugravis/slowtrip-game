import type { Vec3 } from '@/game/core/math'

/** Ground height under a world point. */
export type GroundAt = (x: number, z: number) => number

/** Ground sampled this often along the cable, in meters. */
const STEP = 0.5
/** The cable rides this high over the ground: its radius, plus a margin against z-fighting. */
const CLEARANCE = 0.04
/** Most bends kept: enough for a cable-long convex crest, sampled every half meter. */
export const MAX_BENDS = 48
const MAX_SAMPLES = 128

const us = new Float64Array(MAX_SAMPLES + 2)
const ys = new Float64Array(MAX_SAMPLES + 2)
const hull = new Int32Array(MAX_SAMPLES + 2)

/**
 * Taut cable from `a` to `b` over the ground, in the vertical plane through both: the upper
 * convex hull of the ground profile between them. Writes the bend points (from `a` to `b`, both
 * excluded) into `out` and returns how many. Ground only: props and vehicles are not wrapped.
 * Samples are spaced from `b` (the anchor), so they stay put on the ground while `a` (the vehicle)
 * moves along the cable: the path length changes smoothly. About one sample per half meter, no allocation.
 */
export const wrapOverGround = (a: Vec3, b: Vec3, groundAt: GroundAt, out: Vec3[]): number => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const d = Math.hypot(dx, dz)
  // Samples every STEP back from b, none closer to a than a tenth of a step.
  const samples = Math.min(MAX_SAMPLES, Math.max(0, Math.floor((d - 0.1 * STEP) / STEP)))
  // Profile: a, ground samples strictly between, b; u is the horizontal distance from a.
  let n = 0
  us[n] = 0
  ys[n++] = a.y
  for (let i = samples; i >= 1; i--) {
    const u = d - i * STEP
    const k = u / d
    us[n] = u
    ys[n++] = groundAt(a.x + dx * k, a.z + dz * k) + CLEARANCE
  }
  us[n] = d
  ys[n++] = b.y

  // Upper hull, left to right (Andrew's monotone chain): keep clockwise turns only.
  let h = 0
  for (let i = 0; i < n; i++) {
    while (h >= 2) {
      const o = hull[h - 2]!
      const p = hull[h - 1]!
      const cross = (us[p]! - us[o]!) * (ys[i]! - ys[o]!) - (ys[p]! - ys[o]!) * (us[i]! - us[o]!)
      if (cross < 0) break
      h--
    }
    hull[h++] = i
  }

  // Bends: hull vertices between the ends (evenly thinned past MAX_BENDS, which a 20 m cable never reaches).
  const bends = Math.min(h - 2, MAX_BENDS, out.length)
  for (let j = 0; j < bends; j++) {
    const i = hull[1 + Math.round((j * (h - 3)) / Math.max(1, bends - 1))]!
    const k = d > 0 ? us[i]! / d : 0
    const p = out[j]!
    p.x = a.x + dx * k
    p.y = ys[i]!
    p.z = a.z + dz * k
  }
  return Math.max(0, bends)
}
