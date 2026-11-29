import { hash2 } from '@/game/core/random'
import { faceColor, type FaceSample } from './biomes'
import type { Heightmap } from './heightmap'
import type { TerrainConfig } from './terrainConfig'

/** Renderer-agnostic, non-indexed triangle soup with per-face normals and colors. */
export interface TerrainMeshData {
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  triangleCount: number
}

/**
 * Builds a flat-shaded mesh: every triangle owns its 3 vertices, so normals and
 * colors are constant per face. Quad (ix, iz) is split along the b-c diagonal:
 *   a(ix, iz)   b(ix+1, iz)
 *   c(ix, iz+1) d(ix+1, iz+1)
 * Triangles: (a, c, b) and (b, c, d). Keep in sync with sampleHeight.
 */
export const buildTerrainMesh = (map: Heightmap, config: TerrainConfig): TerrainMeshData => {
  const { segments, resolution, cellSize, heights, mountainWeight, lakeWeight } = map
  const half = map.size / 2
  const triangleCount = segments * segments * 2
  const positions = new Float32Array(triangleCount * 9)
  const normals = new Float32Array(triangleCount * 9)
  const colors = new Float32Array(triangleCount * 9)
  const colorParams = { waterLevel: config.waterLevel, snowLine: config.mountains.snowLine }
  const face: FaceSample = { height: 0, normalY: 1, mountainWeight: 0, lakeWeight: 0, jitter: 0 }
  const rgb = new Float32Array(3)
  let o = 0

  const pushTriangle = (i0: number, i1: number, i2: number, jitter: number): void => {
    const ids = [i0, i1, i2] as const
    for (const id of ids) {
      positions[o] = -half + (id % resolution) * cellSize
      positions[o + 1] = heights[id]!
      positions[o + 2] = -half + Math.floor(id / resolution) * cellSize
      o += 3
    }
    const base = o - 9
    const ax = positions[base]!, ay = positions[base + 1]!, az = positions[base + 2]!
    const e1x = positions[base + 3]! - ax, e1y = positions[base + 4]! - ay, e1z = positions[base + 5]! - az
    const e2x = positions[base + 6]! - ax, e2y = positions[base + 7]! - ay, e2z = positions[base + 8]! - az
    let nx = e1y * e2z - e1z * e2y
    let ny = e1z * e2x - e1x * e2z
    let nz = e1x * e2y - e1y * e2x
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len

    face.height = (ay + positions[base + 4]! + positions[base + 7]!) / 3
    face.normalY = ny
    face.mountainWeight = (mountainWeight[i0]! + mountainWeight[i1]! + mountainWeight[i2]!) / 3
    face.lakeWeight = (lakeWeight[i0]! + lakeWeight[i1]! + lakeWeight[i2]!) / 3
    face.jitter = jitter
    faceColor(face, colorParams, rgb, 0)

    for (let v = 0; v < 3; v++) {
      const k = base + v * 3
      normals[k] = nx
      normals[k + 1] = ny
      normals[k + 2] = nz
      colors[k] = rgb[0]!
      colors[k + 1] = rgb[1]!
      colors[k + 2] = rgb[2]!
    }
  }

  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * resolution + ix
      const b = a + 1
      const c = a + resolution
      const d = c + 1
      pushTriangle(a, c, b, hash2(ix * 2, iz))
      pushTriangle(b, c, d, hash2(ix * 2 + 1, iz))
    }
  }

  return { positions, normals, colors, triangleCount }
}
