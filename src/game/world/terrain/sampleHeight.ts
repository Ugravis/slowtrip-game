import { clamp } from '@/game/core/math'
import type { Heightmap } from './heightmap'

/**
 * Exact height of the rendered surface at world (x, z), following the same
 * triangle split as buildTerrainMesh. Coordinates outside the map are clamped.
 */
export const sampleHeight = (map: Heightmap, x: number, z: number): number => {
  const { segments, resolution, cellSize, heights } = map
  const half = map.size / 2
  const gx = clamp((x + half) / cellSize, 0, segments - 1e-6)
  const gz = clamp((z + half) / cellSize, 0, segments - 1e-6)
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const a = iz * resolution + ix
  const hb = heights[a + 1]!
  const hc = heights[a + resolution]!

  if (fx + fz <= 1) {
    const ha = heights[a]!
    return ha + (hb - ha) * fx + (hc - ha) * fz
  }
  const hd = heights[a + resolution + 1]!
  return hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz)
}
