import type { Heightmap } from '@/game/world/terrain'

/**
 * Rapier heightfields expect a column-major matrix with rows along Z
 * (index = ix * resolution + iz). Our heightmap is row-major along X, so transpose.
 */
export const toRapierHeights = (map: Heightmap): Float32Array => {
  const n = map.resolution
  const out = new Float32Array(n * n)
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) out[ix * n + iz] = map.heights[iz * n + ix]!
  }
  return out
}
