import { createRng } from '@/game/core/random'

export interface Stars {
  /** Unit vectors, above the horizon. */
  directions: Float32Array
  /** RGB, dimmed by the star's brightness. */
  colors: Float32Array
  /** Diameter in CSS pixels. */
  sizes: Float32Array
}

/** Share of the stars gathered along a tilted band, like the Milky Way. */
const BAND_SHARE = 0.35
const BAND_TILT = 0.9
const TINTS = [
  [1, 1, 1],
  [0.75, 0.84, 1],
  [1, 0.9, 0.74],
] as const

/** Random sky, the same for a given seed. Many faint small stars, few bright ones. */
export const buildStars = (count: number, seed = 1): Stars => {
  const rng = createRng(seed)
  const stars: Stars = { directions: new Float32Array(count * 3), colors: new Float32Array(count * 3), sizes: new Float32Array(count) }
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2
    let x: number
    let y: number
    let z: number
    if (rng() < BAND_SHARE) {
      // A great circle with some spread, then tilted.
      const spread = (rng() + rng() + rng() - 1.5) * 0.25
      const across = Math.sin(spread)
      const up = Math.sin(angle) * Math.cos(spread)
      x = Math.cos(angle) * Math.cos(spread)
      y = up * Math.sin(BAND_TILT) + across * Math.cos(BAND_TILT)
      z = up * Math.cos(BAND_TILT) - across * Math.sin(BAND_TILT)
    } else {
      y = rng()
      const r = Math.sqrt(1 - y * y)
      x = Math.cos(angle) * r
      z = Math.sin(angle) * r
    }
    // Below the horizon: mirrored back up.
    stars.directions.set([x, Math.abs(y), z], i * 3)
    const magnitude = rng() ** 4
    const brightness = 0.25 + 0.75 * magnitude
    const tint = TINTS[Math.floor(rng() * TINTS.length)]!
    stars.colors.set([tint[0] * brightness, tint[1] * brightness, tint[2] * brightness], i * 3)
    stars.sizes[i] = 1 + 2.5 * magnitude + rng() * 0.5
  }
  return stars
}
