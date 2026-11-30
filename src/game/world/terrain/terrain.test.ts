import { describe, expect, it } from 'vitest'
import { buildTerrainMesh, DEFAULT_TERRAIN_CONFIG, generateHeightmap, sampleHeight, type TerrainConfig } from '.'

const config = (seed: number): TerrainConfig => ({ ...DEFAULT_TERRAIN_CONFIG, seed, segments: 100 })

describe('generateHeightmap', () => {
  it('is deterministic for a given seed', () => {
    const a = generateHeightmap(config(42))
    const b = generateHeightmap(config(42))
    expect(a.heights).toEqual(b.heights)
    expect(a.x).toEqual(b.x)
  })

  it('differs between seeds', () => {
    expect(generateHeightmap(config(1)).heights).not.toEqual(generateHeightmap(config(2)).heights)
  })

  it('keeps the spawn area flat and above water', () => {
    for (const seed of [1, 7, 99, 1234]) {
      const map = generateHeightmap(config(seed))
      const { spawn } = map
      const { jitter, searchRadius } = DEFAULT_TERRAIN_CONFIG.spawn
      expect(Math.hypot(spawn.x, spawn.z)).toBeLessThanOrEqual(jitter * Math.SQRT2 + searchRadius)
      expect(spawn.y).toBeGreaterThan(DEFAULT_TERRAIN_CONFIG.waterLevel)
      for (const [dx, dz] of [[0, 0], [5, 0], [-4, 4], [0, -6]] as const) {
        expect(sampleHeight(map, spawn.x + dx, spawn.z + dz)).toBeCloseTo(spawn.y, 2)
      }
    }
  })

  it('caps relief near spawn to a walkable cone', () => {
    const { spawn: sp, plains } = DEFAULT_TERRAIN_CONFIG
    const flatEdge = sp.radius + sp.blend
    for (const seed of [1, 7, 99, 1234, 4242]) {
      const map = generateHeightmap({ ...config(seed), segments: 250 })
      for (let a = 0; a < 16; a++) {
        const dirX = Math.cos((a / 16) * Math.PI * 2)
        const dirZ = Math.sin((a / 16) * Math.PI * 2)
        for (let d = flatEdge; d < flatEdge + 60; d += 5) {
          const h = sampleHeight(map, map.spawn.x + dirX * d, map.spawn.z + dirZ * d)
          const ceiling = plains.baseHeight + plains.amplitude + (d - flatEdge) * sp.reliefSlope
          expect(h).toBeLessThanOrEqual(ceiling + 1)
        }
      }
    }
  })

  it('jitters interior vertices but keeps borders straight', () => {
    const map = generateHeightmap(config(3))
    const half = map.size / 2
    expect(map.x[0]).toBe(-half)
    expect(map.z[map.resolution * map.resolution - 1]).toBe(half)
    const interior = map.resolution + 1
    expect(map.x[interior]).not.toBeCloseTo(-half + map.cellSize, 3)
  })
})

describe('sampleHeight', () => {
  it('matches vertex heights exactly', () => {
    const map = generateHeightmap(config(5))
    for (const i of [0, 150, 5050, 7777, map.heights.length - 1]) {
      expect(sampleHeight(map, map.x[i]!, map.z[i]!)).toBeCloseTo(map.heights[i]!, 3)
    }
  })

  it('stays within the surrounding vertex range everywhere', () => {
    const map = generateHeightmap(config(9))
    for (let k = 0; k < 500; k++) {
      const h = sampleHeight(map, ((k * 37) % 500) - 250, ((k * 91) % 500) - 250)
      expect(h).toBeGreaterThanOrEqual(map.minHeight - 1e-3)
      expect(h).toBeLessThanOrEqual(map.maxHeight + 1e-3)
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
