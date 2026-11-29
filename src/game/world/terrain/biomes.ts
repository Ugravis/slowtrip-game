import { lerp } from '@/game/core/math'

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
  meadow: hex(0x4f7f34),
  rock: hex(0x7b746b),
  rockDark: hex(0x5c5650),
  snow: hex(0xeef1f5),
  sand: hex(0xd6c38c),
  lakeBed: hex(0x8a7c58),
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

/** Picks the low-poly color of a terrain face from its biome and shape. */
export const faceColor = (f: FaceSample, p: FaceColorParams, out: Float32Array, offset: number): void => {
  let c: Rgb
  if (f.height < p.waterLevel - 0.4) c = TERRAIN_PALETTE.lakeBed
  else if (f.height < p.waterLevel + 0.8) c = TERRAIN_PALETTE.sand
  else if (f.height > p.snowLine && f.normalY > 0.55) c = TERRAIN_PALETTE.snow
  else if (f.normalY < 0.72) c = f.jitter > 0.5 ? TERRAIN_PALETTE.rock : TERRAIN_PALETTE.rockDark
  else if (f.mountainWeight > 0.35) c = mix(TERRAIN_PALETTE.meadow, TERRAIN_PALETTE.rock, f.mountainWeight - 0.35)
  else c = mix(TERRAIN_PALETTE.grass, TERRAIN_PALETTE.grassDry, f.jitter * 0.6)

  // Subtle brightness variation sells the faceted look.
  const shade = 0.94 + f.jitter * 0.12
  out[offset] = c[0] * shade
  out[offset + 1] = c[1] * shade
  out[offset + 2] = c[2] * shade
}
