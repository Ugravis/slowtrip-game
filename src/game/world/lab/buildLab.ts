import { createRng } from '@/game/core/random'
import { gridBlock, profileBlock, toWorld, type HeightBlock } from '../testLab/blocks'
import { rock } from '../testLab/natureStations'
import { BLUE, CONCRETE, EARTH, YELLOW, at, label, lane, laneStation, rad, range, title } from '../testLab/stationKit'
import type { LabLabel, LabRock, LabSegment, TestLabLayout } from '../testLab/types'
import { propAnchorCandidates } from '../testLab/winchStation'
import { LAB_MAX_HEIGHT, clampLabConfig, type LabConfig, type LabObstacleKind, type LabSide } from './labConfig'

/** Track length, from the start line to the finish line. */
export const LAB_TRACK_LENGTH = 200
/** The track runs north (-Z) along this lane. */
const LANE_X = 0
const HALF_WIDTH = 3.5
/** The first obstacle sits right past the start line; free floor after the last one. */
const LEAD = 1
const RUNOUT = 10
const RAMP_TOP = 3
/** Ditches and trenches are dug in a deck reached by gentle ramps: the floor itself cannot be lowered. */
const DECK_SLOPE = rad(12)
/** Deck thickness left under the deepest point of a ditch. */
const DECK_FLOOR = 0.1
/** Flat deck between its ramps and the nearest dip. */
const DECK_LANDING = 2
/** Lateral width over which a one-sided dip fades into the deck. */
const SIDE_BLEND = 0.15
/** Trench walls lean by this much: a sample grid cannot hold a truly vertical face across `t`. */
const TRENCH_EDGE = 0.005
/** Rounding slack when telling an edge sample from the inside of a dip. */
const EDGE_TOLERANCE = 1e-6
const LINE_WIDTH = 0.12
/** Guard walls around the map, inner face this far from the center line, behind the start and past the finish. */
const WALL_T = 9
const WALL_BACK = 20
const WALL_FRONT = 10
const WALL_THICKNESS = 0.5
const WALL_HEIGHT = 0.6
/** Floor beyond the walls. */
const FLOOR_MARGIN = 1
const ROCK_SEED = 23
/** Rock top above the floor over its radius (see `rock`). */
const ROCK_TOP = 0.9
const MARK_EVERY = 50
/** Safety cap: tiny pitches down the whole track. */
const MAX_OBSTACLES = 2000

/** Teleport target before the start line, facing the track: the same for every config. */
export const LAB_START = laneStation('lab', 'Lab track', LANE_X, HALF_WIDTH, 0).start

const COLORS: Record<LabObstacleKind, HeightBlock['color']> = {
  step: CONCRETE,
  bump: YELLOW,
  wave: CONCRETE,
  mogul: YELLOW,
  log: EARTH,
  rock: CONCRETE,
  ramp: BLUE,
  ditch: EARTH,
  trench: EARTH,
}

const isDug = (kind: LabObstacleKind): kind is 'ditch' | 'trench' => kind === 'ditch' || kind === 'trench'

/** Length of one obstacle along the track. */
export const obstacleFootprint = (c: Pick<LabConfig, 'kind' | 'height' | 'length'>): number => {
  if (c.kind === 'log') return c.height
  if (c.kind === 'ramp') return 2 * c.length + RAMP_TOP
  if (c.kind === 'rock') return Math.max(c.length, (2 * c.height) / ROCK_TOP)
  return c.length
}

/** The first pitch actually used: never less than the obstacle, so obstacles never overlap. */
export const effectivePitch = (c: LabConfig): number => Math.max(c.pitch, obstacleFootprint(c))

/** One obstacle: where it starts, from the lane start, and its height (or depth). */
export interface LabObstacle {
  s: number
  h: number
}

/**
 * The obstacles from `first`, all ending before `last`: the pitch grows by `growth` and the
 * height by `sizeGrowth` after each one; a pitch never shorter than the obstacle it follows.
 */
export const placeObstacles = (c: LabConfig, first: number, last: number): LabObstacle[] => {
  const out: LabObstacle[] = []
  let s = first
  for (let k = 0; k < MAX_OBSTACLES; k++) {
    const h = Math.min(LAB_MAX_HEIGHT, c.height + k * c.sizeGrowth)
    const size = obstacleFootprint({ ...c, height: h })
    if (s + size > last) break
    out.push({ s, h })
    s += Math.max(c.pitch + k * c.growth, size)
  }
  return out
}

/** Side profile [s, height][] of one raised obstacle extruded across its half, from s = 0. */
const profile = (kind: 'step' | 'bump' | 'wave' | 'log' | 'ramp', h: number, len: number): [number, number][] => {
  switch (kind) {
    case 'step':
      return [[0, 0], [0, h], [len, h], [len, 0]]
    case 'bump': {
      const ramp = len * 0.35
      return [[0, 0], [ramp, h], [len - ramp, h], [len, 0]]
    }
    case 'wave':
      return range(0, len, len / 16).map((s): [number, number] => [s, (h / 2) * (1 - Math.cos((2 * Math.PI * s) / len))])
    case 'log': {
      // Upper half of a log lying across the track; skirts close it down to the floor.
      const r = h / 2
      return range(0, h, h / 16).map((s): [number, number] => [s, r + Math.sqrt(Math.max(0, r * r - (s - r) ** 2))])
    }
    case 'ramp':
      return [[0, 0], [len, h], [len + RAMP_TOP, h], [2 * len + RAMP_TOP, 0]]
  }
}

type Half = Exclude<LabSide, 'alternate'>
const sideOf = (side: LabSide, k: number): Half => (side === 'alternate' ? (k % 2 === 0 ? 'left' : 'right') : side)
/** Lateral range of an obstacle: left is -t. */
const span = (half: Half): [number, number] =>
  half === 'left' ? [-HALF_WIDTH, 0] : half === 'right' ? [0, HALF_WIDTH] : [-HALF_WIDTH, HALF_WIDTH]
/** How much of a dip applies at lateral `t`: 1 inside its half, fading across the center line. */
const depthShare = (half: Half, t: number): number => {
  if (half === 'both') return 1
  const toward = half === 'left' ? -t : t
  return Math.min(1, Math.max(0, (toward + SIDE_BLEND) / (2 * SIDE_BLEND)))
}

const KIND_TEXT: Record<LabObstacleKind, string> = {
  step: 'STEP',
  bump: 'BUMP',
  wave: 'WAVES',
  mogul: 'MOGULS',
  log: 'LOG',
  rock: 'ROCKS',
  ramp: 'RAMP',
  ditch: 'DITCH',
  trench: 'TRENCH',
}
const SIDE_TEXT: Record<LabSide, string> = { both: '', left: ' · LEFT', right: ' · RIGHT', alternate: ' · ALTERNATE' }
const cm = (m: number): string => `${Math.round(m * 1000) / 10} cm`
const meters = (m: number): string => `${Math.round(m * 10) / 10} m`

/** Obstacle sizes and spacing painted before the track, e.g. "30 cm +1 cm · 2 m · PITCH 15 m +0.5 m". */
const sizeText = (c: LabConfig): string => {
  const grow = c.sizeGrowth > 0 ? ` +${cm(c.sizeGrowth)}` : ''
  const size =
    c.kind === 'log'
      ? `Ø ${cm(c.height)}${grow}`
      : c.kind === 'ramp'
        ? `${cm(c.height)}${grow} · ${Math.round((Math.atan(c.height / c.length) * 180) / Math.PI)}°`
        : `${cm(c.height)}${grow} · ${meters(c.length)}`
  const spread = c.growth > 0 ? ` +${meters(c.growth)}` : ''
  return `${size} · PITCH ${meters(effectivePitch(c))}${spread}`
}

interface Track {
  blocks: HeightBlock[]
  rocks: LabRock[]
}

const raisedTrack = (c: LabConfig): Track => {
  const p = lane(LANE_X)
  const obstacles = placeObstacles(c, LEAD, LAB_TRACK_LENGTH - RUNOUT)
  const color = COLORS[c.kind]
  if (c.kind === 'rock') {
    const rng = createRng(ROCK_SEED)
    const rocks = obstacles.flatMap(({ s: s0, h }, k) => {
      const rMax = h / ROCK_TOP
      const size = obstacleFootprint({ ...c, height: h })
      const [t0, t1] = span(sideOf(c.side, k))
      const n = Math.max(1, Math.floor((t1 - t0) / (2 * rMax)))
      const cell = (t1 - t0) / n
      return Array.from({ length: n }, (_, i) => {
        const r = rMax * (0.75 + 0.25 * rng())
        const s = s0 + r + rng() * (size - 2 * r)
        const t = t0 + cell * (i + 0.5) + (rng() - 0.5) * Math.max(0, cell - 2 * r)
        const w = toWorld(p, s, t)
        return rock(rng, w.x, w.z, r)
      })
    })
    return { blocks: [], rocks }
  }
  if (c.kind === 'mogul') {
    const n = 12
    const blocks = obstacles.map(({ s: s0, h }, k) => {
      const [t0, t1] = span(sideOf(c.side, k))
      const dome = (s: number, t: number) =>
        h * Math.cos(Math.PI * (s / c.length - 0.5)) ** 2 * Math.cos(Math.PI * ((t - t0) / (t1 - t0) - 0.5)) ** 2
      return gridBlock(at(p, s0), range(0, c.length, c.length / n), range(t0, t1, (t1 - t0) / n), dome, color)
    })
    return { blocks, rocks: [] }
  }
  const kind = c.kind as 'step' | 'bump' | 'wave' | 'log' | 'ramp'
  const blocks = obstacles.map(({ s: s0, h }, k) => {
    const [t0, t1] = span(sideOf(c.side, k))
    return profileBlock(at(p, s0), profile(kind, h, c.length), t0, t1, color)
  })
  return { blocks, rocks: [] }
}

/** One deck over the whole track with every ditch or trench dug in it, its ramp up from the start line. */
const dugTrack = (c: LabConfig): Track => {
  const rampFor = (deck: number) => deck / Math.tan(DECK_SLOPE)
  // The deck must be as thick as the deepest dip; dips placed for a thinner deck only get fewer and shallower.
  const guess = placeObstacles(c, rampFor(c.height + DECK_FLOOR) + DECK_LANDING, LAB_TRACK_LENGTH)
  const deck = Math.max(c.height, ...guess.map((o) => o.h)) + DECK_FLOOR
  const ramp = rampFor(deck)
  const down = LAB_TRACK_LENGTH - ramp
  const obstacles = placeObstacles(c, ramp + DECK_LANDING, down - DECK_LANDING)
  const s = [0, ramp]
  for (const { s: s0 } of obstacles)
    s.push(
      ...(c.kind === 'trench'
        ? [s0, s0 + TRENCH_EDGE, s0 + c.length - TRENCH_EDGE, s0 + c.length]
        : range(s0, s0 + c.length, Math.min(0.25, c.length / 4))),
    )
  s.push(down, LAB_TRACK_LENGTH)
  const deckAt = (si: number) => (si < ramp ? (deck * si) / ramp : si > down ? deck * (1 - (si - down) / ramp) : deck)
  // Edge samples come back a hair off 0 or `length` once offset by the start: they belong to the deck.
  const dip = (u: number, h: number) =>
    u <= EDGE_TOLERANCE || u >= c.length - EDGE_TOLERANCE ? 0 : c.kind === 'trench' ? h : (h / 2) * (1 - Math.cos((2 * Math.PI * u) / c.length))
  /** Index of the last obstacle starting at or before `si`. */
  const find = (si: number) => {
    let lo = 0
    let hi = obstacles.length - 1
    if (hi < 0 || si < obstacles[0]!.s) return -1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (obstacles[mid]!.s <= si) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const height = (si: number, t: number) => {
    const k = find(si)
    if (k < 0) return deckAt(si)
    const o = obstacles[k]!
    return deckAt(si) - dip(si - o.s, o.h) * depthShare(sideOf(c.side, k), t)
  }
  const t = [-HALF_WIDTH, -SIDE_BLEND, SIDE_BLEND, HALF_WIDTH]
  return { blocks: [gridBlock(lane(LANE_X), s, t, height, COLORS[c.kind])], rocks: [] }
}

/** Low guard walls on the four sides: nothing to fall off. */
const walls = (): HeightBlock[] => {
  const p = lane(LANE_X)
  const outer = WALL_T + WALL_THICKNESS
  const back = -WALL_BACK
  const front = LAB_TRACK_LENGTH + WALL_FRONT
  const flat = (s0: number, s1: number): [number, number][] => [[s0, WALL_HEIGHT], [s1, WALL_HEIGHT]]
  return [
    profileBlock(p, flat(back, front), -outer, -WALL_T, CONCRETE),
    profileBlock(p, flat(back, front), WALL_T, outer, CONCRETE),
    profileBlock(p, flat(back - WALL_THICKNESS, back), -outer, outer, CONCRETE),
    profileBlock(p, flat(front, front + WALL_THICKNESS), -outer, outer, CONCRETE),
  ]
}

/**
 * Configurable test corridor: one obstacle repeated down a 200 m straight from
 * the start line, spacing and size growing as asked, painted lane edges, distance
 * marks, start and finish lines, guard walls all around. Rocks are winch anchors. Deterministic.
 */
export const buildLab = (config: LabConfig): TestLabLayout => {
  const c = clampLabConfig(config)
  const { blocks, rocks } = isDug(c.kind) ? dugTrack(c) : raisedTrack(c)
  const p = lane(LANE_X)
  const end = LAB_TRACK_LENGTH
  const line = (s0: number, t0: number, s1: number, t1: number): LabSegment => {
    const a = toWorld(p, s0, t0)
    const b = toWorld(p, s1, t1)
    return { ax: a.x, az: a.z, bx: b.x, bz: b.z, width: LINE_WIDTH }
  }
  const labels: LabLabel[] = [
    title(p, `${KIND_TEXT[c.kind]}${SIDE_TEXT[c.side]}`),
    label(p, sizeText(c), -1.8),
    label(p, 'FINISH', end + 2),
  ]
  for (let s = MARK_EVERY; s < end; s += MARK_EVERY) labels.push(label(p, `${s} m`, s, -HALF_WIDTH - 2.5))
  const margin = WALL_THICKNESS + FLOOR_MARGIN
  const back = toWorld(p, -WALL_BACK - margin, 0)
  const front = toWorld(p, end + WALL_FRONT + margin, 0)
  const side = WALL_T + margin
  const anchorCandidates = propAnchorCandidates(rocks, [])
  return {
    size: end + WALL_BACK + WALL_FRONT,
    floor: { minX: LANE_X - side, maxX: LANE_X + side, minZ: front.z, maxZ: back.z },
    spawn: { x: LAB_START.x, y: 0, z: LAB_START.z },
    blocks: [...blocks, ...walls()],
    rocks,
    wood: [],
    stations: [laneStation('lab', 'Lab track', LANE_X, HALF_WIDTH, end)],
    cones: [],
    labels,
    segments: [
      line(-10, -HALF_WIDTH, end, -HALF_WIDTH),
      line(-10, HALF_WIDTH, end, HALF_WIDTH),
      line(0, -HALF_WIDTH, 0, HALF_WIDTH),
      line(end, -HALF_WIDTH, end, HALF_WIDTH),
    ],
    rings: [],
    pumps: [],
    repairBays: [],
    garages: [],
    cargoSites: [],
    bollards: [],
    anchors: anchorCandidates.filter((a) => a.status === 'kept').map((a) => a.anchor),
    anchorCandidates,
  }
}
