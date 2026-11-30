import { smoothstep } from '@/game/core/math'
import { createRng, hash2 } from '@/game/core/random'
import { gridBlock } from './blocks'
import { rock } from './natureStations'
import { EARTH, LANE_START_Z, label, lane, laneStation, range, title, type StationOut } from './stationKit'
import type { LabRock, LabWood } from './types'

const SEED = 61
const LENGTH = 200
const HALF_WIDTH = 6
/** Mesh resolution: fine enough for the small bumps. */
const GRID = 0.4
/** Ramp from the floor onto the course, and back down. */
const ENDS = 10

/** Smooth value noise in [0, 1]; `seed` decorrelates the octaves. */
const noise = (x: number, y: number, seed: number): number => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const u = smoothstep(0, 1, x - ix)
  const v = smoothstep(0, 1, y - iy)
  const a = hash2(ix + seed, iy)
  const b = hash2(ix + 1 + seed, iy)
  const c = hash2(ix + seed, iy + 1)
  const d = hash2(ix + 1 + seed, iy + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** Ridged noise: sharp crests, wide troughs. */
const ridged = (x: number, y: number, seed: number): number => 1 - Math.abs(2 * noise(x, y, seed) - 1)

/** A wheel rut meandering down the lane, centered at `t = c(s)`. */
const rut = (s: number, t: number, side: -1 | 1): number => {
  const c = side * 0.9 + 0.5 * Math.sin(s / 11 + side)
  return Math.exp(-((t - c) ** 2) / 0.12)
}

/**
 * Height in lane coordinates: hills (~1.2 m over 10 m), sharp ridges (~60 cm over
 * 3 m) and small bumps, raised on a 40 cm bed so two meandering 30 cm ruts can cut
 * into it. Hard from the start, easing to the floor at both ends and sides.
 */
const height = (s: number, t: number): number => {
  const ends = smoothstep(0, ENDS, s) * smoothstep(LENGTH, LENGTH - ENDS, s)
  const sides = smoothstep(HALF_WIDTH, HALF_WIDTH - 2, Math.abs(t))
  const hills = 1.2 * noise(s / 10, t / 10, SEED)
  const ridges = 0.6 * ridged(s / 3, t / 3, SEED + 31)
  const bumps = 0.2 * noise(s / 1.1, t / 1.1, SEED + 57)
  const ruts = 0.3 * Math.max(rut(s, t, -1), rut(s, t, 1))
  return Math.max(0, 0.4 + hills + ridges + bumps - ruts) * ends * sides
}

/** Hard rough ground: hills, sharp ridges, ruts, boulders and thick branches all the way. */
export const hardGround = (x: number): StationOut => {
  const p = lane(x)
  const rng = createRng(SEED)
  // Lane coordinates: s forward from the lane start (world z = LANE_START_Z - s), t to the right (world x = x + t).
  const rocks: LabRock[] = []
  const wood: LabWood[] = []
  for (let k = 0; k < 180; k++) {
    const s = ENDS + rng() * (LENGTH - 2 * ENDS)
    const t = (rng() * 2 - 1) * (HALF_WIDTH - 1.5)
    // Boulders stay below a pickup's axle (0.46 m): taller ones are walls a wheel cannot climb.
    const r = 0.15 + 0.23 * rng() ** 1.5
    rocks.push(rock(rng, x + t, LANE_START_Z - s, r, height(s, t)))
  }
  for (let k = 0; k < 70; k++) {
    const s = ENDS + rng() * (LENGTH - 2 * ENDS)
    const t = (rng() * 2 - 1) * (HALF_WIDTH - 1.5)
    const radius = 0.06 + 0.1 * rng()
    const length = 1.2 + 2 * rng()
    wood.push({ center: { x: x + t, y: height(s, t) + radius * 0.6, z: LANE_START_Z - s }, yaw: rng() * Math.PI, upright: false, length, radius })
  }
  return {
    station: laneStation('hard-ground', 'Hard ground', x, HALF_WIDTH, LENGTH),
    blocks: [gridBlock(p, range(0, LENGTH, GRID), range(-HALF_WIDTH, HALF_WIDTH, GRID), height, EARTH)],
    rocks,
    wood,
    labels: [title(p, 'HARD GROUND'), label(p, 'hills · ridges · ruts', -1)],
  }
}
