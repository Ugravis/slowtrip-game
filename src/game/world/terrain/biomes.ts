import { lerp, smoothstep } from '@/game/core/math'

export type Rgb = readonly [number, number, number]

/** sRGB channel to linear, since vertex colors are consumed in linear space. */
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

const hex = (value: number): Rgb => [
  toLinear(((value >> 16) & 0xff) / 255),
  toLinear(((value >> 8) & 0xff) / 255),
  toLinear((value & 0xff) / 255),
]

export const TERRAIN_PALETTE = {
  grass: hex(0x6f9e3c),
  grassDry: hex(0x93a24a),
  meadow: hex(0x557f35),
  dirt: hex(0x8c7b52),
  rock: hex(0x7d766c),
  rockDark: hex(0x5f5952),
  snow: hex(0xeef1f5),
  sand: hex(0xd6c38c),
  lakeBed: hex(0x8a7c58),
} as const

/** sRGB tints of the biome debug overlay, shared by the shader and the UI legend. */
export const BIOME_DEBUG_COLORS = {
  plains: '#f2cf3a',
  mountains: '#e0531a',
  lakes: '#1f7fd1',
} as const

export interface FaceSample {
  /** Average height of the face. */
  height: number
  /** Y component of the face normal: 1 = flat, 0 = vertical. */
  normalY: number
  mountainWeight: number
  lakeWeight: number
  /** Stable per-face random value in [0, 1). */
  jitter: number
}

export interface FaceColorParams {
  waterLevel: number
  snowLine: number
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
]

/**
 * Picks the low-poly color of a terrain face. Thresholds are dithered with the
 * per-face jitter so biome borders blend instead of forming clean lines.
 */
export const faceColor = (f: FaceSample, p: FaceColorParams, out: Float32Array, offset: number): void => {
  const j = f.jitter
  // 0 below ~30° slope, 1 above ~50°.
  const steepness = smoothstep(0.86, 0.64, f.normalY)
  let c: Rgb
  if (f.height < p.waterLevel - 0.3) c = TERRAIN_PALETTE.lakeBed
  else if (f.height < p.waterLevel + 0.5 + j * 0.7) c = TERRAIN_PALETTE.sand
  else if (f.height > p.snowLine + (j - 0.5) * 5 && f.normalY > 0.6) c = TERRAIN_PALETTE.snow
  else if (steepness > 0.35 + j * 0.5) c = j > 0.45 ? TERRAIN_PALETTE.rock : TERRAIN_PALETTE.rockDark
  else if (steepness > 0.15 + j * 0.4) c = TERRAIN_PALETTE.dirt
  else {
    const grass = mix(TERRAIN_PALETTE.grass, TERRAIN_PALETTE.grassDry, j * 0.5)
    c = mix(grass, TERRAIN_PALETTE.meadow, smoothstep(0.1, 0.7, f.mountainWeight))
  }

  // Subtle brightness variation sells the faceted look.
  const shade = 0.94 + j * 0.12
  out[offset] = c[0] * shade
  out[offset + 1] = c[1] * shade
  out[offset + 2] = c[2] * shade
}
