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

export interface NoiseSample {
  value: number
  dx: number
  dz: number
}

export type DerivativeNoise2D = (x: number, z: number, out: NoiseSample) => NoiseSample

/**
 * Value noise with analytic derivatives (quintic interpolation), output in [-1, 1].
 * Derivatives drive the erosion-like fbm below.
 */
export const createDerivativeNoise = (rng: Rng): DerivativeNoise2D => {
  const perm = new Uint8Array(512)
  const values = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    perm[i] = i
    values[i] = rng() * 2 - 1
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = perm[i]!
    perm[i] = perm[j]!
    perm[j] = t
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i]!
  const lattice = (ix: number, iz: number): number => values[perm[perm[ix & 255]! + (iz & 255)]!]!

  return (x, z, out) => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    const fx = x - ix
    const fz = z - iz
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    const du = 30 * fx * fx * (fx * (fx - 2) + 1)
    const dv = 30 * fz * fz * (fz * (fz - 2) + 1)
    const a = lattice(ix, iz)
    const b = lattice(ix + 1, iz)
    const c = lattice(ix, iz + 1)
    const d = lattice(ix + 1, iz + 1)
    const k1 = b - a
    const k2 = c - a
    const k4 = a - b - c + d
    out.value = a + k1 * u + k2 * v + k4 * u * v
    out.dx = du * (k1 + k4 * v)
    out.dz = dv * (k2 + k4 * u)
    return out
  }
}

// Rotating each octave hides the value-noise lattice axes.
const ROT_COS = Math.cos(0.6435)
const ROT_SIN = Math.sin(0.6435)

/**
 * "Eroded" fbm (after I. Quilez): each octave is damped where the accumulated
 * slope is high, so detail gathers in valleys and summits stay smooth.
 * Returns roughly [0, 1].
 */
export const erodedFbm = (noise: DerivativeNoise2D, x: number, z: number, p: FbmParams): number => {
  const s: NoiseSample = { value: 0, dx: 0, dz: 0 }
  let px = x * p.frequency
  let pz = z * p.frequency
  let sum = 0
  let amp = 1
  let norm = 0
  let dx = 0
  let dz = 0
  for (let i = 0; i < p.octaves; i++) {
    noise(px, pz, s)
    dx += s.dx
    dz += s.dz
    sum += (amp * s.value) / (1 + dx * dx + dz * dz)
    norm += amp
    amp *= p.gain
    const rx = ROT_COS * px - ROT_SIN * pz
    const rz = ROT_SIN * px + ROT_COS * pz
    px = rx * p.lacunarity
    pz = rz * p.lacunarity
  }
  return sum / norm / 2 + 0.5
}
