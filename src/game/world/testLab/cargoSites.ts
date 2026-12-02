import { CARGO_REACH } from '@/game/interact'
import { toWorld, type Placement } from './blocks'
import { offsetLine, sampleRoute, type Piece } from './mountainRoad'
import { label, type StationOut } from './stationKit'
import type { LabCargoSite, LabSegment } from './types'

/** Pad, along its heading: room for the 10x10 (2.5 m wide, 10 m long) and a margin. */
const PAD_WIDTH = 7
const PAD_LENGTH = 13
/** Room on the pad's right for the goods (see `CargoPad`). */
const YARD = 6
/** Teleport target: this far before the pad, facing it. */
const START_BACK = 8
/** Track from the depot's far end to the refuge: one right-hand bend. */
const TRACK: Piece[] = [{ line: 6 }, { radius: 12, deg: 90, turn: 'R' }, { line: 6 }]
/** Track half width and edge line width, in meters: one lane. */
const TRACK_HALF_WIDTH = 3
const TRACK_EDGE = 0.12

/** Pad outline and center line, reach ring, painted title; the station around it. */
const cargoPad = (site: Omit<LabCargoSite, 'place' | 'width' | 'length'>, place: Placement, name: string, title: string): StationOut & { site: LabCargoSite } => {
  const halfW = PAD_WIDTH / 2
  const halfL = PAD_LENGTH / 2
  const segments: LabSegment[] = []
  const line = (s0: number, t0: number, s1: number, t1: number, width = 0.12) => {
    const a = toWorld(place, s0, t0)
    const b = toWorld(place, s1, t1)
    segments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, width })
  }
  for (const t of [-halfW, halfW]) line(-halfL, t, halfL, t)
  for (const s of [-halfL, halfL]) line(s, -halfW, s, halfW)
  const start = { ...toWorld(place, -halfL - START_BACK, 0), yaw: place.yaw }
  // Bounds: the pad, its yard and the start point, whatever the heading.
  const corners = [toWorld(place, -halfL - START_BACK, 0), ...[-halfL, halfL].flatMap((s) => [toWorld(place, s, -halfW), toWorld(place, s, halfW + YARD)])]
  const xs = corners.map((c) => c.x)
  const zs = corners.map((c) => c.z)
  return {
    station: {
      id: site.id,
      name,
      start,
      bounds: { minX: Math.min(...xs) - 3, maxX: Math.max(...xs) + 3, minZ: Math.min(...zs) - 3, maxZ: Math.max(...zs) + 3 },
    },
    site: { ...site, place, width: PAD_WIDTH, length: PAD_LENGTH },
    segments,
    rings: [{ x: place.x, z: place.z, radius: CARGO_REACH, width: 0.08 }],
    labels: [label(place, title, -halfL - 2, 0, 0, 0, 1.1)],
  }
}

/**
 * Supply depot, north-bound, every good endlessly; out of its far end a short track with one bend
 * leads to a refuge that takes every good and supplies none: a short delivery run.
 */
export const depotAndRefuge = (x: number, z: number) => {
  const depot = cargoPad({ id: 'cargo-depot', kind: 'depot', supplies: ['food', 'water', 'firewood', 'gas'], accepts: [] }, { x, z, yaw: 0 }, 'Supply depot', 'DEPOT')
  const { samples } = sampleRoute(x, z - PAD_LENGTH / 2, 0, TRACK)
  const end = samples.at(-1)!
  const place = { ...toWorld(end, PAD_LENGTH / 2, 0), yaw: end.yaw }
  const refuge = cargoPad({ id: 'refuge', kind: 'refuge', supplies: [], accepts: ['food', 'water', 'firewood', 'gas'] }, place, 'Refuge', 'REFUGE')
  refuge.segments!.push(...offsetLine(samples, TRACK_HALF_WIDTH, TRACK_EDGE), ...offsetLine(samples, -TRACK_HALF_WIDTH, TRACK_EDGE))
  return { depot, refuge }
}
