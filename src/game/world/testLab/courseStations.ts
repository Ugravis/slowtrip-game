import type { Vec3 } from '@/game/core/math'
import { LANE_START_Z, label, lane, laneStation, title, type StationOut } from './stationKit'
import type { LabLabel, LabSegment } from './types'

/**
 * Double lane change, ISO 3888-2 style (gates sized from the vehicle width),
 * then a long slalom.
 */
export const laneChange = (x: number, width: number): StationOut => {
  const OFFSET = 3.5
  const gates: [number, number, number, number][] = [
    // s start, length, center offset, gate width
    [0, 12, 0, 1.1 * width + 0.25],
    [25.5, 11, -OFFSET, width + 1],
    [49, 12, 0, Math.min(1.3 * width + 0.25, 3)],
  ]
  const cones: Vec3[] = []
  for (const [s0, length, offset, w] of gates)
    for (let k = 0; k < 4; k++)
      for (const side of [-1, 1]) cones.push({ x: x + offset + (side * w) / 2, y: 0, z: LANE_START_Z - s0 - (k * length) / 3 })
  const SLALOM_START = 110
  const SLALOM_GAP = 18
  const SLALOM_COUNT = 10
  for (let k = 0; k < SLALOM_COUNT; k++) cones.push({ x, y: 0, z: LANE_START_Z - SLALOM_START - k * SLALOM_GAP })
  const p = lane(x)
  return {
    station: laneStation('lane-change', 'Lane change & slalom', x, 5, SLALOM_START + SLALOM_COUNT * SLALOM_GAP),
    cones,
    labels: [title(p, 'LANE CHANGE'), label(p, `slalom ${SLALOM_GAP} m`, SLALOM_START - 8)],
  }
}

/** Open skid pad south of the spawn: radius rings and 30° spokes for steady cornering and roll. */
export const skidPad = (z: number): StationOut => {
  const radii = [10, 20, 30, 40, 50]
  const outer = radii[radii.length - 1]!
  const segments: LabSegment[] = []
  for (let a = 0; a < 360; a += 30) {
    const c = Math.cos((a * Math.PI) / 180)
    const s = Math.sin((a * Math.PI) / 180)
    segments.push({ ax: 5 * c, az: z + 5 * s, bx: (outer + 2) * c, bz: z + (outer + 2) * s, width: 0.1 })
  }
  // Read when driving south from the spawn.
  const labels: LabLabel[] = radii.map((r) => ({ text: `R${r}`, position: { x: 2.5, y: 0, z: z - r + 1.5 }, yaw: Math.PI, pitch: 0, size: 0.9 }))
  labels.push({ text: 'SKID PAD', position: { x: 0, y: 0, z: z - outer - 6 }, yaw: Math.PI, pitch: 0, size: 1.4 })
  const m = outer + 5
  return {
    station: {
      id: 'skid-pad',
      name: 'Skid pad',
      start: { x: 0, z: z - outer - 10, yaw: Math.PI },
      bounds: { minX: -m, maxX: m, minZ: z - m - 8, maxZ: z + m },
    },
    rings: radii.map((radius) => ({ x: 0, z, radius, width: 0.15 })),
    segments,
    labels,
  }
}

/** Long straight running east, with a mark every 10 m: top speed, braking distance. */
export const straight = (z: number, from: number, to: number): StationOut => {
  const HALF = 4
  const segments: LabSegment[] = [-HALF, HALF].map((dz) => ({ ax: from, az: z + dz, bx: to, bz: z + dz, width: 0.15 }))
  const labels: LabLabel[] = []
  for (let d = 0; d <= to - from; d += 10) {
    segments.push({ ax: from + d, az: z - HALF, bx: from + d, bz: z + HALF, width: d % 50 === 0 ? 0.3 : 0.08 })
    if (d % 50 === 0) labels.push({ text: `${d} m`, position: { x: from + d + 2.5, y: 0, z }, yaw: -Math.PI / 2, pitch: 0, size: 1 })
  }
  labels.push({ text: 'STRAIGHT', position: { x: from - 5, y: 0, z }, yaw: -Math.PI / 2, pitch: 0, size: 1.4 })
  return {
    station: {
      id: 'straight',
      name: 'Straight',
      start: { x: from - 10, z, yaw: -Math.PI / 2 },
      bounds: { minX: from - 20, maxX: to + 20, minZ: z - HALF - 4, maxZ: z + HALF + 4 },
    },
    segments,
    labels,
  }
}
