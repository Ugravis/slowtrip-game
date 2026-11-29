import { smoothstep } from '@/game/core/math'
import { createRng, hash2 } from '@/game/core/random'
import { gridBlock } from './blocks'
import { rock } from './natureStations'
import { EARTH, LANE_START_Z, label, lane, laneStation, range, title, type StationOut } from './stationKit'
import type { LabRock, LabWood } from './types'

const SEED = 23
const LENGTH = 180
const HALF_WIDTH = 5
/** Bump size: one noise cell, in meters. */
const CELL = 3.5

/** Smooth value noise in [0, 1]. */
const noise = (x: number, y: number): number => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const u = smoothstep(0, 1, x - ix)
  const v = smoothstep(0, 1, y - iy)
  const a = hash2(ix + SEED, iy)
  const b = hash2(ix + 1 + SEED, iy)
  const c = hash2(ix + SEED, iy + 1)
  const d = hash2(ix + 1 + SEED, iy + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** Mound height: bumps growing from ~15 cm to ~90 cm along the lane, easing to the floor at both ends and sides. */
const height = (s: number, t: number): number => {
  const grow = 0.15 + 0.75 * (s / LENGTH)
  const ends = smoothstep(0, 8, s) * smoothstep(LENGTH, LENGTH - 8, s)
  const sides = smoothstep(HALF_WIDTH, HALF_WIDTH - 1.5, Math.abs(t))
  const n = 0.65 * noise(s / CELL, t / CELL) + 0.35 * noise(s / (CELL * 0.45) + 17, t / (CELL * 0.45))
  return grow * n * ends * sides
}

/** Earth mounds strewn with stones and branches: mixed natural ground, the closest thing to a real trail. */
export const roughGround = (x: number): StationOut => {
  const p = lane(x)
  const rng = createRng(SEED)
  // Lane coordinates: s forward from the lane start (world z = LANE_START_Z - s), t to the right (world x = x + t).
  const rocks: LabRock[] = []
  const wood: LabWood[] = []
  for (let k = 0; k < 90; k++) {
    const s = 6 + rng() * (LENGTH - 12)
    const t = (rng() * 2 - 1) * (HALF_WIDTH - 1)
    const r = (0.12 + 0.4 * (s / LENGTH)) * (0.7 + 0.6 * rng())
    rocks.push(rock(rng, x + t, LANE_START_Z - s, r, height(s, t)))
  }
  for (let k = 0; k < 110; k++) {
    const s = 6 + rng() * (LENGTH - 12)
    const t = (rng() * 2 - 1) * (HALF_WIDTH - 1)
    // Short branches follow the mounds better; thick ones get rarer.
    const radius = 0.025 + (rng() < 0.15 ? 0.08 : 0.035) * rng()
    const length = 0.8 + 1.6 * rng()
    wood.push({ center: { x: x + t, y: height(s, t) + radius * 0.6, z: LANE_START_Z - s }, yaw: rng() * Math.PI, upright: false, length, radius })
  }
  return {
    station: laneStation('rough-ground', 'Rough ground', x, HALF_WIDTH, LENGTH),
    blocks: [gridBlock(p, range(0, LENGTH, 0.5), range(-HALF_WIDTH, HALF_WIDTH, 0.5), height, EARTH)],
    rocks,
    wood,
    labels: [title(p, 'ROUGH GROUND'), label(p, 'mounds 15 → 90 cm', -1)],
  }
}
