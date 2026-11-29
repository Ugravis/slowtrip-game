export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** Hermite smoothstep, returns 0 below edge0 and 1 above edge1. */
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Polynomial smooth minimum: like Math.min with a rounded joint of width k. */
export const smin = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
  return lerp(b, a, h) - k * h * (1 - h)
}

/** Frame-rate independent exponential damping factor. */
export const damp = (lambda: number, dt: number): number => 1 - Math.exp(-lambda * dt)

export interface Vec3 {
  x: number
  y: number
  z: number
}
