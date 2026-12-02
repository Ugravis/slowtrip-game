import type { StationOut } from './stationKit'
import type { LabLabel, LabSegment } from './types'

/** Two-lane road, in meters: 3.5 m lanes. */
const HALF_WIDTH = 3.5
const EDGE_WIDTH = 0.15
const CENTER_WIDTH = 0.12
/** Center line: 3 m dashes, 10 m gaps (rural road). */
const DASH = 3
const DASH_PERIOD = 13
/** Sampling step along the road: short enough for smooth painted curves. */
const STEP = 1
const MARGIN = 6

export type Piece = { line: number } | { radius: number; deg: number; turn: 'L' | 'R' }

/**
 * Mountain pass, flat: a few sweeping bends, linked esses, then a ladder of hairpins (lacets)
 * with short straights between them, the last two tighter. Radii are road center radii.
 */
const ROUTE: Piece[] = [
  { line: 20 },
  { radius: 80, deg: 35, turn: 'L' },
  { line: 20 },
  { radius: 50, deg: 70, turn: 'R' },
  { line: 10 },
  { radius: 35, deg: 80, turn: 'L' },
  { line: 8 },
  { radius: 30, deg: 85, turn: 'R' },
  { line: 15 },
  { radius: 60, deg: 50, turn: 'L' },
  { line: 10 },
  { radius: 40, deg: 80, turn: 'L' },
  { line: 90 },
  { radius: 16, deg: 180, turn: 'L' },
  { line: 60 },
  { radius: 16, deg: 180, turn: 'R' },
  { line: 60 },
  { radius: 14, deg: 180, turn: 'L' },
  { line: 60 },
  { radius: 12, deg: 180, turn: 'R' },
  { line: 40 },
  { radius: 40, deg: 60, turn: 'L' },
  { line: 30 },
]

interface Sample {
  x: number
  z: number
  yaw: number
}

/** Heading `yaw` (0 north, -Z; positive turns left) as a unit vector, and its left normal. */
const dir = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) })
const left = (yaw: number) => {
  const d = dir(yaw)
  return { x: d.z, z: -d.x }
}

/** Road center, every `STEP` meters, from the start pose. Also marks where each curve begins. */
export const sampleRoute = (x0: number, z0: number, yaw0: number, route: Piece[] = ROUTE) => {
  const samples: Sample[] = [{ x: x0, z: z0, yaw: yaw0 }]
  const curves: { at: Sample; radius: number }[] = []
  let { x, z, yaw } = samples[0]!
  for (const p of route) {
    const length = 'line' in p ? p.line : (p.radius * p.deg * Math.PI) / 180
    const turn = 'line' in p ? 0 : (p.turn === 'L' ? 1 : -1) / p.radius
    if (!('line' in p)) curves.push({ at: { x, z, yaw }, radius: p.radius })
    const n = Math.max(1, Math.round(length / STEP))
    const ds = length / n
    for (let i = 0; i < n; i++) {
      // Midpoint heading: exact on straights, second-order on arcs.
      const d = dir(yaw + (turn * ds) / 2)
      x += d.x * ds
      z += d.z * ds
      yaw += turn * ds
      samples.push({ x, z, yaw })
    }
  }
  return { samples, curves }
}

/** Polyline offset `t` meters to the left of the center, straight runs merged into one segment. */
export const offsetLine = (samples: Sample[], t: number, width: number): LabSegment[] => {
  const pt = (s: Sample) => {
    const n = left(s.yaw)
    return { x: s.x + n.x * t, z: s.z + n.z * t }
  }
  const out: LabSegment[] = []
  let a = pt(samples[0]!)
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i]!
    const next = samples[i + 1]
    if (next && Math.abs(next.yaw - s.yaw) < 1e-9 && Math.abs(s.yaw - samples[i - 1]!.yaw) < 1e-9) continue
    const b = pt(s)
    out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, width })
    a = b
  }
  return out
}

/** Dashed center line: consecutive samples inside a dash become segments. */
const centerDashes = (samples: Sample[]): LabSegment[] => {
  const out: LabSegment[] = []
  for (let i = 1; i < samples.length; i++) {
    const s = (i - 0.5) * STEP
    if (s % DASH_PERIOD > DASH) continue
    const a = samples[i - 1]!
    const b = samples[i]!
    out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, width: CENTER_WIDTH })
  }
  return out
}

/** Flat mountain road west of the lanes, starting at (`x`, `z`) heading north. */
export const mountainRoad = (x: number, z: number): StationOut => {
  const { samples, curves } = sampleRoute(x, z, 0)
  const labels: LabLabel[] = curves.map(({ at, radius }) => {
    // Painted in the right lane, just before the curve.
    const back = dir(at.yaw)
    const n = left(at.yaw)
    return {
      text: `R${radius}`,
      position: { x: at.x - back.x * 4 - n.x * 1.75, y: 0, z: at.z - back.z * 4 - n.z * 1.75 },
      yaw: at.yaw,
      pitch: 0,
      size: 0.9,
    }
  })
  labels.push({ text: 'MOUNTAIN ROAD', position: { x, y: 0, z: z + 4 }, yaw: 0, pitch: 0, size: 1.1 })
  const xs = samples.map((s) => s.x)
  const zs = samples.map((s) => s.z)
  const m = HALF_WIDTH + MARGIN
  return {
    station: {
      id: 'mountain-road',
      name: 'Mountain road',
      start: { x, z: z + 10, yaw: 0 },
      bounds: { minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minZ: Math.min(...zs) - m, maxZ: z + 10 + m },
    },
    segments: [
      ...offsetLine(samples, HALF_WIDTH, EDGE_WIDTH),
      ...offsetLine(samples, -HALF_WIDTH, EDGE_WIDTH),
      ...centerDashes(samples),
    ],
    labels,
  }
}
