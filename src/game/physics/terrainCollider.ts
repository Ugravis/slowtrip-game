import type { Heightmap } from '@/game/world/terrain'

export interface TrimeshData {
  vertices: Float32Array
  indices: Uint32Array
}

/**
 * Indexed triangle mesh matching the rendered terrain exactly.
 * A Rapier heightfield cannot be used: it requires a regular grid, ours is jittered.
 */
export const buildTerrainTrimesh = (map: Heightmap): TrimeshData => {
  const n = map.x.length
  const vertices = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    vertices[i * 3] = map.x[i]!
    vertices[i * 3 + 1] = map.heights[i]!
    vertices[i * 3 + 2] = map.z[i]!
  }
  return { vertices, indices: map.indices }
}
