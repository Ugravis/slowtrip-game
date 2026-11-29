import { createRng, type Rng } from '@/game/core/random'
import { LANE_START_Z, label, lane, laneStation, title, type StationOut } from './stationKit'
import type { LabRock, LabSegment, LabWood } from './types'

/** Fixed seeds: the same rocks and wood on every load. */
const ROCK_SEED = 7
const FOREST_SEED = 11
const HALF_WIDTH = 4

/** Low-poly boulder of radius ~r, flattened, sunk a little into the ground at height `ground`. */
export const rock = (rng: Rng, x: number, z: number, r: number, ground = 0): LabRock => {
  const points = new Float32Array(14 * 3)
  for (let i = 0; i < 14; i++) {
    // Random direction on the sphere, flattened: boulders sit low.
    const y = rng() * 2 - 1
    const a = rng() * Math.PI * 2
    const ring = Math.sqrt(1 - y * y)
    const d = r * (0.75 + 0.35 * rng())
    points.set([Math.cos(a) * ring * d, y * d * 0.7, Math.sin(a) * ring * d], i * 3)
  }
  return { center: { x, y: ground + r * 0.15, z }, points }
}

const edges = (x: number, length: number): LabSegment[] =>
  [-HALF_WIDTH, HALF_WIDTH].map((t) => ({ ax: x + t, az: LANE_START_Z, bx: x + t, bz: LANE_START_Z - length, width: 0.15 }))

/** Corridor of boulders, small at the entry and growing toward the end. */
export const rockGarden = (x: number): StationOut => {
  const rng = createRng(ROCK_SEED)
  const LENGTH = 150
  const rocks: LabRock[] = []
  for (let s = 6; s < LENGTH; s += 1.6) {
    const grow = (s - 6) / (LENGTH - 6)
    for (let k = 0; k < 3; k++) {
      const r = (0.15 + 0.6 * grow) * (0.8 + 0.4 * rng())
      rocks.push(rock(rng, x + (rng() * 2 - 1) * (HALF_WIDTH - r), LANE_START_Z - s - rng(), r))
    }
  }
  const p = lane(x)
  return {
    station: laneStation('rocks', 'Rock garden', x, HALF_WIDTH, LENGTH),
    rocks,
    segments: edges(x, LENGTH),
    labels: [title(p, 'ROCKS'), label(p, '15 → 75 cm', 2)],
  }
}

/**
 * Forest floor: branch litter, logs across the trail of rising diameter, then
 * stumps, half-buried roots, branch piles and a few boulders.
 */
export const forestTrail = (x: number): StationOut => {
  const rng = createRng(FOREST_SEED)
  const p = lane(x)
  const wood: LabWood[] = []
  const rocks: LabRock[] = []
  const lateral = (margin: number) => x + (rng() * 2 - 1) * (HALF_WIDTH - margin)
  const branch = (s: number, sink = 1) => {
    const radius = 0.025 + 0.035 * rng()
    wood.push({ center: { x: lateral(0.5), y: radius * sink, z: LANE_START_Z - s }, yaw: rng() * Math.PI, upright: false, length: 1 + 2 * rng(), radius })
  }

  // Branch litter.
  for (let s = 6; s < 50; s += 0.7) branch(s + rng())
  for (let k = 0; k < 15; k++) rocks.push(rock(rng, lateral(0.3), LANE_START_Z - 6 - rng() * 44, 0.1 + 0.15 * rng()))

  // Logs across the trail, a few degrees off square.
  const diameters = [0.15, 0.2, 0.25, 0.3, 0.4, 0.5]
  diameters.forEach((d, k) => {
    const r = d / 2
    const yaw = Math.PI / 2 + (rng() * 2 - 1) * 0.4
    wood.push({ center: { x: x + (rng() - 0.5), y: r * 0.85, z: LANE_START_Z - 60 - k * 10 }, yaw, upright: false, length: 9, radius: r })
    branch(64 + k * 10)
    branch(65 + k * 10)
  })

  // Stumps, roots, branch piles, boulders.
  for (let k = 0; k < 16; k++) {
    const height = 0.25 + 0.3 * rng()
    const radius = 0.2 + 0.15 * rng()
    wood.push({ center: { x: lateral(radius), y: height / 2, z: LANE_START_Z - 125 - rng() * 55 }, yaw: 0, upright: true, length: height, radius })
  }
  for (let k = 0; k < 22; k++) {
    const radius = 0.06 + 0.05 * rng()
    wood.push({ center: { x: lateral(1), y: radius * 0.4, z: LANE_START_Z - 125 - rng() * 55 }, yaw: rng() * Math.PI, upright: false, length: 1.5 + 2 * rng(), radius })
  }
  for (const s of [135, 152, 170]) {
    const cx = lateral(1.5)
    for (let layer = 0; layer < 3; layer++)
      for (let k = 0; k < 3; k++) {
        const radius = 0.04 + 0.03 * rng()
        const yaw = rng() * Math.PI
        wood.push({ center: { x: cx + (rng() - 0.5), y: radius + layer * 0.08, z: LANE_START_Z - s + (rng() - 0.5) }, yaw, upright: false, length: 2 + rng(), radius })
      }
  }
  for (let k = 0; k < 12; k++) rocks.push(rock(rng, lateral(0.6), LANE_START_Z - 125 - rng() * 55, 0.3 + 0.25 * rng()))

  const LENGTH = 185
  return {
    station: laneStation('forest', 'Forest trail', x, HALF_WIDTH, LENGTH),
    wood,
    rocks,
    segments: edges(x, LENGTH),
    labels: [
      title(p, 'FOREST TRAIL'),
      label(p, 'branches', 2),
      label(p, 'logs 15 → 50 cm', 54),
      label(p, 'stumps · roots · piles', 119),
    ],
  }
}

/** Rotation taking a +Y cylinder to the piece's axis: upright, or lying along its yaw (Ry(yaw)·Rx(-90°)). */
export const woodRotation = (w: LabWood): { x: number; y: number; z: number; w: number } => {
  if (w.upright) return { x: 0, y: 0, z: 0, w: 1 }
  const a = Math.sin(w.yaw / 2)
  const b = Math.cos(w.yaw / 2)
  const s = Math.SQRT1_2
  return { x: -b * s, y: a * s, z: a * s, w: b * s }
}
