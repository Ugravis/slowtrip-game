/** All tunable parameters of the terrain generator. Distances in meters. */
export interface TerrainConfig {
  seed: number
  /** World edge length (square). */
  size: number
  /** Quads per side. Drives vertex count: (segments + 1)^2. */
  segments: number
  /** Random XZ offset of grid vertices, as a fraction of a cell. Breaks the grid look. */
  vertexJitter: number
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
    /** Lowest plains altitude above water. */
    baseHeight: number
    /** Rolling hills height range. */
    amplitude: number
    /** Typical hill size (noise wavelength). */
    scale: number
    octaves: number
  }
  mountains: {
    height: number
    /** Typical summit spacing (noise wavelength). */
    scale: number
    octaves: number
    /** Share of the height given by the smooth massif vs the eroded relief. */
    massif: number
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
    /** Radius kept free of lakes. */
    lakeClearRadius: number
    /** Max mountain rise per meter away from the flat area (0.6 ≈ 31°). */
    reliefSlope: number
    /** Max random offset of the spawn search start from the map center. */
    jitter: number
    /** How far from its start the spawn may move to land in plains. */
    searchRadius: number
  }
}

export const DEFAULT_TERRAIN_CONFIG: TerrainConfig = {
  seed: 0,
  size: 500,
  segments: 200,
  vertexJitter: 0.22,
  waterLevel: 0,
  biome: {
    scale: 300,
    mountainThreshold: 0.1,
    lakeThreshold: 0.25,
    transition: 0.5,
    warp: 50,
  },
  plains: {
    baseHeight: 1.5,
    amplitude: 7,
    scale: 140,
    octaves: 4,
  },
  mountains: {
    height: 70,
    scale: 150,
    octaves: 6,
    massif: 0.35,
    snowLine: 50,
  },
  lakes: {
    depth: 6,
  },
  spawn: {
    radius: 10,
    blend: 25,
    lakeClearRadius: 60,
    reliefSlope: 0.6,
    jitter: 25,
    searchRadius: 120,
  },
}
