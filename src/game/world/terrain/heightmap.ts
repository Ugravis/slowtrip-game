import { clamp, lerp, smin, smoothstep, type Vec3 } from '@/game/core/math'
import { createRng, hash2 } from '@/game/core/random'
import { createDerivativeNoise, createNoise, erodedFbm, fbm, type FbmParams } from './noise'
import type { TerrainConfig } from './terrainConfig'

/**
 * Jittered grid of terrain vertices centered on the world origin.
 * Per-vertex arrays are row-major: index = iz * resolution + ix.
 */
export interface Heightmap {
  size: number
  segments: number
  /** Vertices per side (segments + 1). */
  resolution: number
  cellSize: number
  /** Vertex world positions (X and Z are jittered, borders stay straight). */
  x: Float32Array
  z: Float32Array
  heights: Float32Array
  /** Per-vertex raw biome noise value: < 0 lakes, ~0 plains, > 0 mountains. */
  biomeValue: Float32Array
  /** Per-vertex effective mountain biome weight in [0, 1]. */
  mountainWeight: Float32Array
  /** Per-vertex lake biome weight in [0, 1]. */
  lakeWeight: Float32Array
  /** Triangle vertex indices, 6 per cell, cells in row-major order. Counter-clockwise from above. */
  indices: Uint32Array
  minHeight: number
  maxHeight: number
  /** Ground point at the center of the flat spawn area. */
  spawn: Vec3
  spawnRadius: number
}

const LACUNARITY = 2
const GAIN = 0.5
/** Above ~0.25 neighbouring jitters can fold triangles over. */
const MAX_JITTER = 0.24
const SLOPE_CAP_SMOOTHING = 6
/** Biome weights tolerated over the spawn flat area: foothills are fine, peaks are not. */
const SPAWN_MAX_MOUNTAIN = 0.2
const SPAWN_MAX_LAKE = 0.1
/** Biome noise multiplier at the map center, back to 1 at CENTER_DAMPING_RADIUS. */
const CENTER_BIOME_DAMPING = 0.45
const CENTER_DAMPING_RADIUS = 160
const SPAWN_SEARCH_STEP = 10

/** Biome-noise values where each biome starts and reaches full weight. */
export interface BiomeBands {
  mountainStart: number
  mountainFull: number
  /** Lake bands apply to the negated biome value. */
  lakeStart: number
  lakeFull: number
}

/**
 * Mountains ramp over a wide band so massifs rise through foothills and keep
 * the rounded shape of the noise on top.
 */
export const biomeBands = ({ biome }: TerrainConfig): BiomeBands => ({
  mountainStart: biome.mountainThreshold,
  mountainFull: biome.mountainThreshold + biome.transition * 2,
  lakeStart: biome.lakeThreshold,
  lakeFull: biome.lakeThreshold + biome.transition * 1.5,
})

export const generateHeightmap = (config: TerrainConfig): Heightmap => {
  const { size, segments, biome, plains, mountains, lakes, spawn, waterLevel } = config
  const rng = createRng(config.seed)
  const bands = biomeBands(config)
  // One independent noise field per concern, all derived from the seed.
  const biomeNoise = createNoise(rng)
  const warpNoise = createNoise(rng)
  const plainsNoise = createNoise(rng)
  const mountainNoise = createDerivativeNoise(rng)
  const lakeNoise = createNoise(rng)
  const jitterSalt = Math.floor(rng() * 65536)

  const half = size / 2
  const startX = (rng() * 2 - 1) * spawn.jitter
  const startZ = (rng() * 2 - 1) * spawn.jitter
  const flatEdge = spawn.radius + spawn.blend
  const lakeClearEdge = Math.max(flatEdge + 1, spawn.lakeClearRadius)

  const plainsParams: FbmParams = { frequency: 1 / plains.scale, octaves: plains.octaves, lacunarity: LACUNARITY, gain: GAIN }
  const mountainParams: FbmParams = { frequency: 1 / mountains.scale, octaves: mountains.octaves, lacunarity: LACUNARITY, gain: GAIN }
  const lakeParams: FbmParams = { frequency: 1 / 60, octaves: 2, lacunarity: LACUNARITY, gain: GAIN }
  const biomeParams: FbmParams = { frequency: 1 / biome.scale, octaves: 3, lacunarity: LACUNARITY, gain: 0.4 }

  /** Biome value: < 0 lakes, around 0 plains, > 0 mountains. */
  const biomeAt = (x: number, z: number): number => {
    const wx = x + warpNoise(x * 0.008, z * 0.008) * biome.warp
    const wz = z + warpNoise(x * 0.008 + 100, z * 0.008 + 100) * biome.warp
    // Gently favour plains toward the map center, where the spawn is searched.
    const centerDamping = lerp(CENTER_BIOME_DAMPING, 1, smoothstep(0, CENTER_DAMPING_RADIUS, Math.hypot(x, z)))
    return fbm(biomeNoise, wx, wz, biomeParams) * 1.8 * centerDamping
  }
  /** How much a point exceeds the biome weights tolerated at spawn (<= 0 is fine). */
  const outsidePlains = (x: number, z: number): number => {
    const b = biomeAt(x, z)
    return Math.max(
      smoothstep(bands.mountainStart, bands.mountainFull, b) - SPAWN_MAX_MOUNTAIN,
      smoothstep(bands.lakeStart, bands.lakeFull, -b) - SPAWN_MAX_LAKE,
    )
  }
  const { x: spawnX, z: spawnZ } = findSpawn(startX, startZ, flatEdge, spawn.searchRadius, half, outsidePlains)

  /** Gently rolling ground, always above water. */
  const plainsHeight = (x: number, z: number): number =>
    plains.baseHeight + plains.amplitude * clamp(fbm(plainsNoise, x, z, plainsParams) * 0.8 + 0.5, 0, 1)

  const spawnHeight = plainsHeight(spawnX, spawnZ)

  const resolution = segments + 1
  const cellSize = size / segments
  const count = resolution * resolution
  const xs = new Float32Array(count)
  const zs = new Float32Array(count)
  const heights = new Float32Array(count)
  const biomeValue = new Float32Array(count)
  const mountainWeight = new Float32Array(count)
  const lakeWeight = new Float32Array(count)
  const jitter = clamp(config.vertexJitter, 0, MAX_JITTER) * cellSize
  let minHeight = Infinity
  let maxHeight = -Infinity

  for (let iz = 0; iz < resolution; iz++) {
    const edgeZ = iz === 0 || iz === segments
    for (let ix = 0; ix < resolution; ix++) {
      const edgeX = ix === 0 || ix === segments
      const i = iz * resolution + ix
      const x = -half + ix * cellSize + (edgeX ? 0 : (hash2(ix + jitterSalt, iz) * 2 - 1) * jitter)
      const z = -half + iz * cellSize + (edgeZ ? 0 : (hash2(ix, iz + jitterSalt) * 2 - 1) * jitter)
      const distToSpawn = Math.hypot(x - spawnX, z - spawnZ)

      const b = biomeAt(x, z)
      let mW = smoothstep(bands.mountainStart, bands.mountainFull, b)
      const lW = smoothstep(bands.lakeStart, bands.lakeFull, -b) * smoothstep(flatEdge, lakeClearEdge, distToSpawn)

      let h = plainsHeight(x, z)
      if (mW > 0) {
        const relief = smoothstep(0.1, 1, erodedFbm(mountainNoise, x, z, mountainParams))
        const rise = mountains.height * mW * (mountains.massif + (1 - mountains.massif) * relief)
        // Near spawn, cap the rise to a walkable cone so relief starts right
        // after the flat area without forming a wall.
        const cap = Math.max(0, distToSpawn - flatEdge) * spawn.reliefSlope
        const capped = Math.max(0, smin(rise, cap, SLOPE_CAP_SMOOTHING))
        h += capped
        // Effective weight: a mountain flattened by the cap no longer counts as one.
        if (rise > 0) mW *= Math.min(1, capped / rise)
      }
      if (lW > 0) {
        const bed = waterLevel - lakes.depth * (0.75 + 0.25 * fbm(lakeNoise, x, z, lakeParams))
        h = lerp(h, bed, lW)
      }
      h = lerp(spawnHeight, h, smoothstep(spawn.radius, flatEdge, distToSpawn))

      xs[i] = x
      zs[i] = z
      heights[i] = h
      biomeValue[i] = b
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
    x: xs,
    z: zs,
    heights,
    biomeValue,
    mountainWeight,
    lakeWeight,
    indices: triangulate(heights, segments),
    minHeight,
    maxHeight,
    spawn: { x: spawnX, y: spawnHeight, z: spawnZ },
    spawnRadius: spawn.radius,
  }
}

/**
 * Spirals out from (x, z), up to maxRadius, for a spot whose flat area
 * (center + rim) sits fully in plains, so the spawn avoids mountains and lakes.
 * If none fits, returns the spot that strays least outside the plains band.
 */
const findSpawn = (
  x: number,
  z: number,
  flatEdge: number,
  maxRadius: number,
  half: number,
  outsidePlains: (x: number, z: number) => number,
): { x: number; z: number } => {
  const limit = half - flatEdge - SPAWN_SEARCH_STEP
  const score = (cx: number, cz: number): number => {
    let worst = outsidePlains(cx, cz)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      worst = Math.max(worst, outsidePlains(cx + Math.cos(a) * flatEdge, cz + Math.sin(a) * flatEdge))
    }
    return worst
  }
  let best = { x, z }
  let bestScore = Infinity
  for (let r = 0; r <= maxRadius; r += SPAWN_SEARCH_STEP) {
    const steps = Math.max(1, Math.floor((2 * Math.PI * r) / SPAWN_SEARCH_STEP))
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2
      const cx = x + Math.cos(a) * r
      const cz = z + Math.sin(a) * r
      if (Math.abs(cx) > limit || Math.abs(cz) > limit) continue
      const sc = score(cx, cz)
      if (sc <= 0) return { x: cx, z: cz }
      if (sc < bestScore) {
        bestScore = sc
        best = { x: cx, z: cz }
      }
    }
  }
  return best
}

/**
 * Splits each quad along the diagonal with the smaller height difference,
 * so ridges and valleys follow the terrain instead of a fixed grid direction.
 *   a(ix, iz)   b(ix+1, iz)
 *   c(ix, iz+1) d(ix+1, iz+1)
 */
const triangulate = (heights: Float32Array, segments: number): Uint32Array => {
  const resolution = segments + 1
  const indices = new Uint32Array(segments * segments * 6)
  let o = 0
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * resolution + ix
      const b = a + 1
      const c = a + resolution
      const d = c + 1
      if (Math.abs(heights[a]! - heights[d]!) < Math.abs(heights[b]! - heights[c]!)) {
        indices.set([a, c, d, a, d, b], o)
      } else {
        indices.set([a, c, b, b, c, d], o)
      }
      o += 6
    }
  }
  return indices
}
