/** All tunable parameters of the terrain generator. Distances in meters. */
export interface TerrainConfig {
  seed: number
  /** World edge length (square). */
  size: number
  /** Quads per side. Drives vertex count: (segments + 1)^2. */
  segments: number
  waterLevel: number

  /** Large-scale noise that decides which biome covers an area. */
  biome: {
    /** Typical biome feature size (noise wavelength). */
    scale: number
    /** Biome value above which mountains start. */
    mountainThreshold: number
    /** Negative biome value below which lakes start (absolute value). */
    lakeThreshold: number
    /** Width of the blend band between biomes, in biome-noise units. */
    transition: number
    /** Domain warp strength, breaks up round biome blobs. */
    warp: number
  }
  plains: {
    baseHeight: number
    amplitude: number
    /** Typical hill size (noise wavelength). */
    scale: number
    octaves: number
  }
  mountains: {
    height: number
    /** Typical ridge size (noise wavelength). */
    scale: number
    octaves: number
    snowLine: number
  }
  lakes: {
    depth: number
  }
  spawn: {
    /** Fully flat radius around the spawn point. */
    radius: number
    /** Distance over which the flat area blends into the terrain. */
    blend: number
    /** Radius kept free of mountains and lakes. */
    biomeClearRadius: number
    /** Max random offset of the spawn from the map center. */
    jitter: number
  }
}

export const DEFAULT_TERRAIN_CONFIG: TerrainConfig = {
  seed: 0,
  size: 500,
  segments: 200,
  waterLevel: 0,
  biome: {
    scale: 250,
    mountainThreshold: 0.2,
    lakeThreshold: 0.3,
    transition: 0.25,
    warp: 40,
  },
  plains: {
    baseHeight: 2.5,
    amplitude: 3,
    scale: 85,
    octaves: 4,
  },
  mountains: {
    height: 90,
    scale: 140,
    octaves: 5,
    snowLine: 55,
  },
  lakes: {
    depth: 7,
  },
  spawn: {
    radius: 20,
    blend: 30,
    biomeClearRadius: 90,
    jitter: 25,
  },
}
