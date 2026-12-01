import { smoothstep } from '@/game/core/math'
import { createRng } from '@/game/core/random'
import { convexSection, type Anchor } from '@/game/winch'
import { gridBlock, profileBlock, toWorld, type HeightBlock, type Placement } from './blocks'
import { rock } from './natureStations'
import { CONCRETE, EARTH, grade, label, rad, range, title, type StationOut } from './stationKit'
import type { AnchorCandidate, LabBollard, LabRock, LabStation, LabWood } from './types'

const SEED = 23
/** Teleport target: this far before a lane, facing it: the first anchors are within a cable of it. */
const START_BACK = 3
const MARGIN = 3
const LANE_HALF_WIDTH = 6
const DESCENT_DEG = 20
const BOLLARD: Omit<LabBollard, 'base'> = { height: 1, radius: 0.14 }
/** Strap height below the bollard top. */
const STRAP_DROP = 0.15
/** Tree trunks: tall enough to read as trees, thick enough to hold. */
const TREE = { length: 7, radius: 0.3 }
/** Props too small to hold a vehicle are not anchors: stumps and trunks from this radius, rocks from this one. */
const MIN_WOOD_RADIUS = 0.2
const MIN_ROCK_RADIUS = 0.6
/** Prop anchors closer than this, center to center on the ground, in meters, are one spot: only the biggest prop of a cluster is kept. */
const PROP_ANCHOR_SPACING = 4
/** An upright trunk this tall counts as a tree. */
const TREE_HEIGHT = 2

type Profile = [number, number][]

/** Height of a profile at `s`, linear between its points (the last of repeated points wins: steps). */
const heightOn = (profile: Profile, s: number): number => {
  for (let i = profile.length - 1; i > 0; i--) {
    const [s0, h0] = profile[i - 1]!
    const [s1, h1] = profile[i]!
    if (s >= s0 && s <= s1) return s1 > s0 ? h0 + ((h1 - h0) * (s - s0)) / (s1 - s0) : h1
  }
  return 0
}

/** Rise easing from `deg` to flat over `run`, sampled every half meter, appended to `profile` from its last point. */
const crest = (profile: Profile, deg: number, run: number): void => {
  let [s, h] = profile[profile.length - 1]!
  const n = Math.round(run * 2)
  for (let i = 1; i <= n; i++) {
    h += 0.5 * Math.tan(rad(deg * (1 - (i - 0.5) / n)))
    s += 0.5
    profile.push([s, h])
  }
}

/** Height a crest of `deg` over `run` gains. */
const crestRise = (deg: number, run: number): number => {
  const p: Profile = [[0, 0]]
  crest(p, deg, run)
  return p[p.length - 1]![1]
}

interface Builder {
  blocks: HeightBlock[]
  bollards: LabBollard[]
  anchors: Anchor[]
  wood: LabWood[]
  rocks: LabRock[]
}

const bollard = (out: Builder, id: string, x: number, y: number, z: number): void => {
  const b: LabBollard = { base: { x, y, z }, ...BOLLARD }
  out.bollards.push(b)
  out.anchors.push({ id, kind: 'bollard', position: { x, y: y + b.height - STRAP_DROP, z }, radius: b.radius })
}

/** Tree standing on the ground at `y`: an anchor through `propAnchorCandidates`. */
const tree = (out: Builder, x: number, y: number, z: number): void => {
  out.wood.push({ center: { x, y: y + TREE.length / 2, z }, yaw: 0, upright: true, ...TREE })
}

/** Station over the lane area `s` in [-START_BACK, maxS], `t` in [minT, maxT], whatever the lane heading. */
const station = (id: string, name: string, p: Placement, maxS: number, minT: number, maxT: number): LabStation => {
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const s of [-START_BACK, maxS])
    for (const t of [minT, maxT]) {
      const w = toWorld(p, s, t)
      bounds.minX = Math.min(bounds.minX, w.x - MARGIN)
      bounds.maxX = Math.max(bounds.maxX, w.x + MARGIN)
      bounds.minZ = Math.min(bounds.minZ, w.z - MARGIN)
      bounds.maxZ = Math.max(bounds.maxZ, w.z + MARGIN)
    }
  return { id, name, start: { ...toWorld(p, -START_BACK, 0), yaw: p.yaw }, bounds }
}

/** 45° wall (100 %) rounding over into a plateau: bollards and a tree on top. */
const wall = (out: Builder, p: Placement): LabStation => {
  const top = 4.6
  const kickRun = 1.5
  const kickTop = kickRun * Math.tan(rad(20))
  const crestRun = 6
  const wallTop = top - crestRise(45, crestRun)
  const profile: Profile = [
    [0, 0],
    // Short 20° kick: bumpers do not dig in at the foot.
    [kickRun, kickTop],
    [kickRun + (wallTop - kickTop), wallTop],
  ]
  crest(profile, 45, crestRun)
  const crestEnd = profile[profile.length - 1]![0]
  const plateauEnd = crestEnd + 16
  const run = top / Math.tan(rad(DESCENT_DEG))
  profile.push([plateauEnd, top], [plateauEnd + run, 0])
  out.blocks.push(profileBlock(p, profile, -LANE_HALF_WIDTH, LANE_HALF_WIDTH, CONCRETE))
  // Within a cable's reach of the foot, along the lane sides: the vehicle passes between them.
  for (const side of [-1, 1]) {
    const w = toWorld(p, crestEnd + 3, side * (LANE_HALF_WIDTH - 0.5))
    bollard(out, `winch-wall-${side}`, w.x, top, w.z)
  }
  const t = toWorld(p, plateauEnd - 2, 2.5)
  tree(out, t.x, top, t.z)
  return station('winch-wall', 'Winch · 45° wall', p, plateauEnd + run, -LANE_HALF_WIDTH, LANE_HALF_WIDTH)
}

/** Three rocky ledges, 1.2 m faces at 50° with rounded lips: a bollard on each tread. */
const ledges = (out: Builder, p: Placement): LabStation => {
  const rise = 1.2
  const faceDeg = 50
  const lip = 1.5
  const tread = 10
  const lipRise = crestRise(faceDeg, lip)
  const profile: Profile = [[0, 0]]
  const treadStarts: number[] = []
  for (let k = 0; k < 3; k++) {
    const [s0, h0] = profile[profile.length - 1]!
    // Short 20° kick, the face, the lip easing into the tread.
    const kick = 0.6
    const kickTop = h0 + kick * Math.tan(rad(20))
    const faceTop = h0 + rise - lipRise
    profile.push([s0 + kick, kickTop], [s0 + kick + (faceTop - kickTop) / Math.tan(rad(faceDeg)), faceTop])
    crest(profile, faceDeg, lip)
    const [s1, h1] = profile[profile.length - 1]!
    treadStarts.push(s1)
    profile.push([s1 + tread, h1])
  }
  const [topEnd, top] = profile[profile.length - 1]!
  const run = top / Math.tan(rad(DESCENT_DEG))
  profile.push([topEnd + run, 0])
  out.blocks.push(profileBlock(p, profile, -LANE_HALF_WIDTH, LANE_HALF_WIDTH, CONCRETE))
  treadStarts.forEach((s0, k) => {
    const w = toWorld(p, s0 + 4, (k % 2 === 0 ? 1 : -1) * (LANE_HALF_WIDTH - 0.5))
    bollard(out, `winch-ledge-${k + 1}`, w.x, heightOn(profile, s0 + 4), w.z)
  })
  return station('winch-ledges', 'Winch · rocky ledges', p, topEnd + run, -LANE_HALF_WIDTH, LANE_HALF_WIDTH)
}

/**
 * Pit: open to the south, 40° banks on three sides; trees on the west rim, bollards on the
 * east one, boulders on the north one. Every way out is a winch pull, sideways ones included.
 */
const pit = (out: Builder, p: Placement, rng: ReturnType<typeof createRng>): LabStation => {
  const halfWidth = 7
  const entry = 4
  const length = 22
  const height = 3.5
  const rise = height / Math.tan(rad(40))
  const rim = 5
  const outer = height / Math.tan(rad(25))
  const bank: Profile = [
    [0, 0],
    [rise, height],
    [rise + rim, height],
    [rise + rim + outer, 0],
  ]
  const depth = entry + length
  const reach = rise + rim + outer
  // East bank (s runs +X), west bank (s runs -X), north bank.
  const east = toWorld(p, 0, halfWidth)
  out.blocks.push(profileBlock({ ...east, yaw: p.yaw - Math.PI / 2 }, bank, -(depth + reach), -entry / 2, EARTH))
  const west = toWorld(p, 0, -halfWidth)
  out.blocks.push(profileBlock({ ...west, yaw: p.yaw + Math.PI / 2 }, bank, entry / 2, depth + reach, EARTH))
  out.blocks.push(profileBlock({ ...toWorld(p, depth, 0), yaw: p.yaw }, bank, -(halfWidth + reach), halfWidth + reach, EARTH))
  const rimMid = rise + rim / 2
  for (const s of [entry + 4, entry + 12, entry + 20]) {
    const w = toWorld(p, s, -(halfWidth + rimMid))
    tree(out, w.x, height, w.z)
    const e = toWorld(p, s, halfWidth + rimMid)
    bollard(out, `winch-pit-${s}`, e.x, height, e.z)
  }
  for (const t of [-4, 4]) {
    const w = toWorld(p, depth + rimMid, t)
    out.rocks.push(rock(rng, w.x, w.z, 1.2, height))
  }
  return station('winch-pit', 'Winch · pit', p, depth + reach, -(halfWidth + reach), halfWidth + reach)
}

/** Wooded hill steepening from 25° to 40°, taller than a cable: hop from tree to tree. */
const hill = (out: Builder, p: Placement): LabStation => {
  const profile: Profile = [[0, 0]]
  for (const deg of [25, 32, 40]) {
    const [s, h] = profile[profile.length - 1]!
    profile.push([s + 6, h + 6 * Math.tan(rad(deg))])
  }
  crest(profile, 40, 5)
  const [crestEnd, top] = profile[profile.length - 1]!
  const plateauEnd = crestEnd + 12
  const run = top / Math.tan(rad(25))
  profile.push([plateauEnd, top], [plateauEnd + run, 0])
  out.blocks.push(profileBlock(p, profile, -LANE_HALF_WIDTH - 2, LANE_HALF_WIDTH + 2, EARTH))
  // Trees about every 6 m up the slope, alternating sides, then bollards on top.
  ;[3, 9, 15, 20].forEach((s, k) => {
    const w = toWorld(p, s, (k % 2 === 0 ? 1 : -1) * (LANE_HALF_WIDTH + 0.5))
    tree(out, w.x, heightOn(profile, s) - 0.2, w.z)
  })
  for (const side of [-1, 1]) {
    const w = toWorld(p, crestEnd + 3, side * (LANE_HALF_WIDTH - 0.5))
    bollard(out, `winch-hill-${side}`, w.x, top, w.z)
  }
  return station('winch-hill', 'Winch · wooded hill', p, plateauEnd + run, -LANE_HALF_WIDTH - 2, LANE_HALF_WIDTH + 2)
}

/** 25° side slope, low edge on the left, eased in and out; bollards along the high shoulder. */
const bank = (out: Builder, p: Placement): LabStation => {
  const deg = 25
  const low = -4
  const high = 4
  const shoulder = 9
  const length = 46
  const ease = 7
  const top = (high - low) * Math.tan(rad(deg))
  const s = range(0, length, 1)
  const t = [low, high, shoulder]
  const fade = (si: number) => smoothstep(0, ease, si) * smoothstep(0, ease, length - si)
  out.blocks.push(gridBlock(p, s, t, (si, tj) => fade(si) * Math.min(top, ((tj - low) / (high - low)) * top), EARTH))
  for (const si of [12, 23, 34]) {
    const w = toWorld(p, si, (high + shoulder) / 2)
    bollard(out, `winch-bank-${si}`, w.x, fade(si) * top, w.z)
  }
  return station('winch-bank', 'Winch · side slope', p, length, low, shoulder)
}

/**
 * Rocky ramp: 22° up to a 3 m deck, strewn with boulders and logs; trees along both sides and
 * on the deck to winch from. A tricky line to pick, not a wall.
 */
const rockyRamp = (out: Builder, p: Placement, rng: ReturnType<typeof createRng>): LabStation => {
  const halfWidth = 5
  const top = 3
  const rampStart = 2
  const rampEnd = rampStart + top / Math.tan(rad(22))
  const deckEnd = rampEnd + 9
  const run = top / Math.tan(rad(18))
  const profile: Profile = [
    [0, 0],
    [rampStart, 0],
    [rampEnd, top],
    [deckEnd, top],
    [deckEnd + run, 0],
  ]
  out.blocks.push(profileBlock(p, profile, -halfWidth, halfWidth, EARTH))
  // Boulders [s, t, radius]: staggered so a line exists, never a straight one.
  const boulders: [number, number, number][] = [
    [3.5, -2.8, 0.8],
    [5, 2.2, 0.65],
    [6.8, -0.2, 0.55],
    [8.2, 3.4, 0.9],
    [9.5, -3.3, 1],
    [12, 1, 0.7],
    [14.5, -2.5, 0.6],
  ]
  for (const [s, t, r] of boulders) {
    const w = toWorld(p, s, t)
    out.rocks.push(rock(rng, w.x, w.z, r, heightOn(profile, s) - 0.1))
  }
  // Logs lying across the lane [s, t, length, radius].
  // Thin enough for a wheel to climb with the winch's help (a 4x4 wheel is 0.46 m in radius).
  const logs: [number, number, number, number][] = [
    [4.5, 1.5, 4, 0.14],
    [7.5, -2.8, 3, 0.12],
    [13.5, 3, 3.5, 0.16],
  ]
  for (const [s, t, length, radius] of logs) {
    const w = toWorld(p, s, t)
    out.wood.push({ center: { x: w.x, y: heightOn(profile, s) + radius * 0.8, z: w.z }, yaw: p.yaw + Math.PI / 2, upright: false, length, radius })
  }
  // Trees beside the ramp on the floor, and on the deck.
  for (const s of [1, 7, 13, 19]) {
    for (const side of [-1, 1]) {
      const w = toWorld(p, s, side * (halfWidth + 1.2))
      tree(out, w.x, 0, w.z)
    }
  }
  for (const t of [-3.5, 3.5]) {
    const w = toWorld(p, deckEnd - 1.5, t)
    tree(out, w.x, top, w.z)
  }
  return station('winch-rocky-ramp', 'Winch · rocky ramp', p, deckEnd + run, -halfWidth - 2, halfWidth + 2)
}

/**
 * Winch park, west of the spawn. The rocky ramp right by the fleet, heading north; then five
 * lanes heading south from z = 15, each a recovery the vehicles cannot drive out of. Anchors are
 * bollards, trees and boulders.
 */
export const winchPark = (): StationOut[] => {
  const rng = createRng(SEED)
  const south = Math.PI
  const lanes: [Placement, (out: Builder, p: Placement) => LabStation, string, number][] = [
    [{ x: -42, z: 36, yaw: 0 }, (o, p) => rockyRamp(o, p, rng), 'WINCH · ROCKY RAMP', 22],
    [{ x: -75, z: 15, yaw: south }, wall, 'WINCH · WALL', 45],
    [{ x: -100, z: 15, yaw: south }, ledges, 'WINCH · LEDGES', 50],
    [{ x: -145, z: 15, yaw: south }, (o, p) => pit(o, p, rng), 'WINCH · PIT', 40],
    [{ x: -190, z: 15, yaw: south }, hill, 'WINCH · HILL', 40],
    [{ x: -220, z: 15, yaw: south }, bank, 'WINCH · SIDE SLOPE', 25],
  ]
  return lanes.map(([p, build, name, deg]) => {
    const out: Builder = { blocks: [], bollards: [], anchors: [], wood: [], rocks: [] }
    const st = build(out, p)
    const labels = [title(p, name)]
    if (deg > 0) labels.push(label(p, grade(deg), -2.5, 0, 0, 0, 0.7))
    return { station: st, labels, ...out }
  })
}

/** Horizontal extent of a boulder around its center. */
const rockRadius = (r: LabRock): number => {
  let max = 0
  for (let i = 0; i < r.points.length; i += 3) max = Math.max(max, Math.hypot(r.points[i]!, r.points[i + 2]!))
  return max
}

/** Strap height on a boulder, as a share of its top above its center: low enough to hold, high enough to show. */
const ROCK_STRAP_HEIGHT = 0.35

/**
 * Every boulder and upright trunk the winch could hook to, each with its verdict: the kept ones are
 * the props strong enough to winch from, one per cluster. Lying logs are no candidate.
 */
export const propAnchorCandidates = (rocks: LabRock[], wood: LabWood[]): AnchorCandidate[] => {
  const out: AnchorCandidate[] = []
  rocks.forEach((r, i) => {
    // Strap around the boulder at that height, hugging its section.
    let top = 0
    for (let k = 1; k < r.points.length; k += 3) top = Math.max(top, r.points[k]!)
    const y = top * ROCK_STRAP_HEIGHT
    const outline = convexSection(r.points, y)
    if (!outline) return
    let radius = 0
    for (let k = 0; k < outline.length; k += 2) radius = Math.max(radius, Math.hypot(outline[k]!, outline[k + 1]!))
    const anchor: Anchor = { id: `rock-${i}`, kind: 'rock', position: { x: r.center.x, y: r.center.y + y, z: r.center.z }, radius, outline }
    out.push({ anchor, status: rockRadius(r) < MIN_ROCK_RADIUS ? 'small' : 'kept' })
  })
  wood.forEach((w, i) => {
    if (!w.upright) return
    const isTree = w.length >= TREE_HEIGHT
    const base = w.center.y - w.length / 2
    // Low on a tree (less leverage), near the top of a stump.
    const y = isTree ? base + 0.6 : base + w.length * 0.7
    const anchor: Anchor = { id: `wood-${i}`, kind: isTree ? 'tree' : 'stump', position: { x: w.center.x, y, z: w.center.z }, radius: w.radius }
    out.push({ anchor, status: w.radius < MIN_WOOD_RADIUS ? 'small' : 'kept' })
  })
  // Thin out clusters: a heap of boulders is one anchor spot, not one per boulder. Trees are placed
  // on purpose and always stay; then the biggest boulders and stumps, away from what is kept.
  const isTree = (a: Anchor): boolean => a.kind === 'tree'
  const big = out.filter((c) => c.status === 'kept')
  big.sort((a, b) => (isTree(a.anchor) === isTree(b.anchor) ? b.anchor.radius - a.anchor.radius : isTree(a.anchor) ? -1 : 1))
  const kept: Anchor[] = []
  for (const c of big) {
    const a = c.anchor
    const near = kept.some((k) => Math.hypot(k.position.x - a.position.x, k.position.z - a.position.z) < PROP_ANCHOR_SPACING)
    if (isTree(a) || !near) kept.push(a)
    else c.status = 'cluster'
  }
  return out
}
