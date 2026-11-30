import { clamp } from '@/game/core/math'
import type { Heightmap } from './heightmap'

const EPSILON = -1e-6

/**
 * Exact height of the rendered surface at world (x, z). Vertices are jittered,
 * so the point may lie in a triangle of a neighbouring cell: search the 3x3
 * cells around the regular-grid guess. Coordinates outside the map are clamped.
 */
export const sampleHeight = (map: Heightmap, x: number, z: number): number => {
  const { segments, cellSize, indices, heights } = map
  const half = map.size / 2
  const cx = clamp(x, -half, half)
  const cz = clamp(z, -half, half)
  const gx = Math.min(Math.floor((cx + half) / cellSize), segments - 1)
  const gz = Math.min(Math.floor((cz + half) / cellSize), segments - 1)

  for (let dz = 0; dz <= 2; dz++) {
    const iz = gz + (dz === 2 ? -1 : dz === 1 ? 1 : 0)
    if (iz < 0 || iz >= segments) continue
    for (let dx = 0; dx <= 2; dx++) {
      const ix = gx + (dx === 2 ? -1 : dx === 1 ? 1 : 0)
      if (ix < 0 || ix >= segments) continue
      const base = (iz * segments + ix) * 6
      for (let t = 0; t < 6; t += 3) {
        const h = triangleHeight(map, indices[base + t]!, indices[base + t + 1]!, indices[base + t + 2]!, cx, cz)
        if (h !== null) return h
      }
    }
  }
  // Unreachable for a valid map; fall back to the nearest vertex.
  return heights[gz * map.resolution + gx]!
}

const triangleHeight = (map: Heightmap, i0: number, i1: number, i2: number, x: number, z: number): number | null => {
  const { x: xs, z: zs, heights } = map
  const x0 = xs[i0]!, z0 = zs[i0]!
  const e1x = xs[i1]! - x0, e1z = zs[i1]! - z0
  const e2x = xs[i2]! - x0, e2z = zs[i2]! - z0
  const px = x - x0, pz = z - z0
  const det = e1x * e2z - e2x * e1z
  const u = (px * e2z - e2x * pz) / det
  const v = (e1x * pz - px * e1z) / det
  if (u < EPSILON || v < EPSILON || u + v > 1 - EPSILON) return null
  const h0 = heights[i0]!
  return h0 + (heights[i1]! - h0) * u + (heights[i2]! - h0) * v
}
