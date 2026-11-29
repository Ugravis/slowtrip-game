import { createNoise2D, type NoiseFunction2D } from 'simplex-noise'
import type { Rng } from '@/game/core/random'

export interface FbmParams {
  frequency: number
  octaves: number
  lacunarity: number
  gain: number
}

export const createNoise = (rng: Rng): NoiseFunction2D => createNoise2D(rng)

/** Fractal Brownian motion, normalized to roughly [-1, 1]. */
export const fbm = (noise: NoiseFunction2D, x: number, z: number, p: FbmParams): number => {
  let sum = 0
  let amp = 1
  let freq = p.frequency
  let norm = 0
  for (let i = 0; i < p.octaves; i++) {
    sum += noise(x * freq, z * freq) * amp
    norm += amp
    amp *= p.gain
    freq *= p.lacunarity
  }
  return sum / norm
}

/** Ridged multifractal, normalized to [0, 1]: sharp crests for mountains. */
export const ridged = (noise: NoiseFunction2D, x: number, z: number, p: FbmParams): number => {
  let sum = 0
  let amp = 1
  let freq = p.frequency
  let norm = 0
  let weight = 1
  for (let i = 0; i < p.octaves; i++) {
    let n = 1 - Math.abs(noise(x * freq, z * freq))
    n *= n * weight
    weight = Math.min(1, n * 2)
    sum += n * amp
    norm += amp
    amp *= p.gain
    freq *= p.lacunarity
  }
  return sum / norm
}
