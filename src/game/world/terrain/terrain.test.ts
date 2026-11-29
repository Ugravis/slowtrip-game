import { describe, expect, it } from 'vitest'
import { buildTerrainMesh, DEFAULT_TERRAIN_CONFIG, generateHeightmap, sampleHeight, type TerrainConfig } from '.'

const config = (seed: number): TerrainConfig => ({ ...DEFAULT_TERRAIN_CONFIG, seed, segments: 100 })

describe('generateHeightmap', () => {
  it('is deterministic for a given seed', () => {
    expect(generateHeightmap(config(42)).heights).toEqual(generateHeightmap(config(42)).heights)
  })

  it('differs between seeds', () => {
    expect(generateHeightmap(config(1)).heights).not.toEqual(generateHeightmap(config(2)).heights)
  })

  it('keeps the spawn area flat and above water', () => {
    for (const seed of [1, 7, 99, 1234]) {
      const map = generateHeightmap(config(seed))
      const { spawn } = map
      expect(Math.hypot(spawn.x, spawn.z)).toBeLessThanOrEqual(DEFAULT_TERRAIN_CONFIG.spawn.jitter * Math.SQRT2)
      expect(spawn.y).toBeGreaterThan(DEFAULT_TERRAIN_CONFIG.waterLevel)
      for (const [dx, dz] of [[0, 0], [10, 0], [-8, 8], [0, -12]] as const) {
        expect(sampleHeight(map, spawn.x + dx, spawn.z + dz)).toBeCloseTo(spawn.y, 1)
      }
    }
  })
})

describe('sampleHeight', () => {
  it('matches grid vertices exactly', () => {
    const map = generateHeightmap(config(5))
    const half = map.size / 2
    for (const [ix, iz] of [[0, 0], [10, 20], [99, 50], [100, 100]] as const) {
      const expected = map.heights[iz * map.resolution + ix]!
      expect(sampleHeight(map, -half + ix * map.cellSize, -half + iz * map.cellSize)).toBeCloseTo(expected, 4)
    }
  })
})

describe('buildTerrainMesh', () => {
  it('produces upward-facing flat triangles', () => {
    const map = generateHeightmap(config(3))
    const mesh = buildTerrainMesh(map, config(3))
    expect(mesh.triangleCount).toBe(100 * 100 * 2)
    expect(mesh.positions.length).toBe(mesh.triangleCount * 9)
    for (let i = 1; i < mesh.normals.length; i += 3) expect(mesh.normals[i]!).toBeGreaterThan(0)
  })
})
