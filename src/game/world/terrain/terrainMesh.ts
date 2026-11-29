import { hash2 } from '@/game/core/random'
import { faceColor, type FaceSample } from './biomes'
import type { Heightmap } from './heightmap'
import type { TerrainConfig } from './terrainConfig'

/** Renderer-agnostic, non-indexed triangle soup with per-face normals and colors. */
export interface TerrainMeshData {
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  /** Raw biome noise value per vertex (smoothly interpolated), for debug overlays. */
  biome: Float32Array
  triangleCount: number
}

/**
 * Builds a flat-shaded mesh from the heightmap triangulation: every triangle
 * owns its 3 vertices, so normals and colors are constant per face.
 */
export const buildTerrainMesh = (map: Heightmap, config: TerrainConfig): TerrainMeshData => {
  const { indices, heights, x: xs, z: zs, mountainWeight, lakeWeight, biomeValue } = map
  const triangleCount = indices.length / 3
  const positions = new Float32Array(triangleCount * 9)
  const normals = new Float32Array(triangleCount * 9)
  const colors = new Float32Array(triangleCount * 9)
  const biome = new Float32Array(triangleCount * 3)
  const colorParams = { waterLevel: config.waterLevel, snowLine: config.mountains.snowLine }
  const face: FaceSample = { height: 0, normalY: 1, mountainWeight: 0, lakeWeight: 0, jitter: 0 }
  const rgb = new Float32Array(3)

  for (let t = 0; t < triangleCount; t++) {
    const i0 = indices[t * 3]!
    const i1 = indices[t * 3 + 1]!
    const i2 = indices[t * 3 + 2]!
    const base = t * 9
    for (const [v, id] of [[0, i0], [1, i1], [2, i2]] as const) {
      positions[base + v * 3] = xs[id]!
      positions[base + v * 3 + 1] = heights[id]!
      positions[base + v * 3 + 2] = zs[id]!
      biome[t * 3 + v] = biomeValue[id]!
    }

    const ax = xs[i0]!, ay = heights[i0]!, az = zs[i0]!
    const e1x = xs[i1]! - ax, e1y = heights[i1]! - ay, e1z = zs[i1]! - az
    const e2x = xs[i2]! - ax, e2y = heights[i2]! - ay, e2z = zs[i2]! - az
    let nx = e1y * e2z - e1z * e2y
    let ny = e1z * e2x - e1x * e2z
    let nz = e1x * e2y - e1y * e2x
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len

    face.height = (ay + heights[i1]! + heights[i2]!) / 3
    face.normalY = ny
    face.mountainWeight = (mountainWeight[i0]! + mountainWeight[i1]! + mountainWeight[i2]!) / 3
    face.lakeWeight = (lakeWeight[i0]! + lakeWeight[i1]! + lakeWeight[i2]!) / 3
    face.jitter = hash2(t, i0)
    faceColor(face, colorParams, rgb, 0)

    for (let v = 0; v < 9; v += 3) {
      normals[base + v] = nx
      normals[base + v + 1] = ny
      normals[base + v + 2] = nz
      colors[base + v] = rgb[0]!
      colors[base + v + 1] = rgb[1]!
      colors[base + v + 2] = rgb[2]!
    }
  }

  return { positions, normals, colors, biome, triangleCount }
}
