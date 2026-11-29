import { lerp, smoothstep, type Vec3 } from '@/game/core/math'
import { createRng } from '@/game/core/random'
import { createNoise, fbm, ridged, type FbmParams } from './noise'
import type { TerrainConfig } from './terrainConfig'

/**
 * Grid of height samples centered on the world origin.
 * Arrays are row-major: index = iz * resolution + ix.
 */
export interface Heightmap {
  size: number
  segments: number
  /** Vertices per side (segments + 1). */
  resolution: number
  cellSize: number
  heights: Float32Array
  /** Per-vertex mountain biome weight in [0, 1]. */
  mountainWeight: Float32Array
  /** Per-vertex lake biome weight in [0, 1]. */
  lakeWeight: Float32Array
  minHeight: number
  maxHeight: number
  /** Ground point at the center of the flat spawn area. */
  spawn: Vec3
}

const LACUNARITY = 2
const GAIN = 0.5

export const generateHeightmap = (config: TerrainConfig): Heightmap => {
  const { size, segments, biome, plains, mountains, lakes, spawn, waterLevel } = config
  const rng = createRng(config.seed)
  // One independent noise field per concern, all derived from the seed.
  const biomeNoise = createNoise(rng)
  const warpNoise = createNoise(rng)
  const plainsNoise = createNoise(rng)
  const mountainNoise = createNoise(rng)
  const lakeNoise = createNoise(rng)

  const half = size / 2
  const spawnX = (rng() * 2 - 1) * spawn.jitter
  const spawnZ = (rng() * 2 - 1) * spawn.jitter
  const spawnHeight = plains.baseHeight
  const flatEdge = spawn.radius + spawn.blend
  const clearEdge = Math.max(flatEdge + 1, spawn.biomeClearRadius)

  const plainsParams: FbmParams = {
    frequency: 1 / plains.scale,
    octaves: plains.octaves,
    lacunarity: LACUNARITY,
    gain: GAIN,
  }
  const mountainParams: FbmParams = {
    frequency: 1 / mountains.scale,
    octaves: mountains.octaves,
    lacunarity: LACUNARITY,
    gain: GAIN,
  }
  const lakeParams: FbmParams = { frequency: 0.02, octaves: 2, lacunarity: LACUNARITY, gain: GAIN }
  const biomeParams: FbmParams = {
    frequency: 1 / biome.scale,
    octaves: 2,
    lacunarity: LACUNARITY,
    gain: 0.35,
  }

  const resolution = segments + 1
  const cellSize = size / segments
  const count = resolution * resolution
  const heights = new Float32Array(count)
  const mountainWeight = new Float32Array(count)
  const lakeWeight = new Float32Array(count)
  let minHeight = Infinity
  let maxHeight = -Infinity

  for (let iz = 0; iz < resolution; iz++) {
    const z = -half + iz * cellSize
    for (let ix = 0; ix < resolution; ix++) {
      const x = -half + ix * cellSize
      const i = iz * resolution + ix
      const distToSpawn = Math.hypot(x - spawnX, z - spawnZ)

      // Biome value: < 0 lakes, around 0 plains, > 0 mountains.
      const wx = x + warpNoise(x * 0.01, z * 0.01) * biome.warp
      const wz = z + warpNoise(x * 0.01 + 100, z * 0.01 + 100) * biome.warp
      const biomeClear = smoothstep(flatEdge, clearEdge, distToSpawn)
      const b = fbm(biomeNoise, wx, wz, biomeParams) * 1.6 * biomeClear

      const mW = smoothstep(biome.mountainThreshold, biome.mountainThreshold + biome.transition, b)
      const lW = smoothstep(biome.lakeThreshold, biome.lakeThreshold + biome.transition, -b)

      let h = plains.baseHeight + fbm(plainsNoise, x, z, plainsParams) * plains.amplitude
      if (mW > 0) h += mW * ridged(mountainNoise, x, z, mountainParams) * mountains.height
      if (lW > 0) {
        const bed = waterLevel - lakes.depth * (0.7 + 0.3 * fbm(lakeNoise, x, z, lakeParams))
        h = lerp(h, bed, lW)
      }

      // Flatten the spawn area.
      h = lerp(spawnHeight, h, smoothstep(spawn.radius, flatEdge, distToSpawn))

      heights[i] = h
      mountainWeight[i] = mW
      lakeWeight[i] = lW
      if (h < minHeight) minHeight = h
      if (h > maxHeight) maxHeight = h
    }
  }

  return {
    size,
    segments,
    resolution,
    cellSize,
    heights,
    mountainWeight,
    lakeWeight,
    minHeight,
    maxHeight,
    spawn: { x: spawnX, y: spawnHeight, z: spawnZ },
  }
}
