import { lerp, smoothstep, type Vec3 } from '@/game/core/math'
import type { WalkState } from '@/game/player'
import type { Doors } from './doors'
import { innerDepth, wallCoords, type InteriorSpec, type OpeningSpec } from './interiorSpec'

/** Walker's radius inside: narrower than its capsule outside, for the aisles. */
export const CABIN_RADIUS = 0.22
/**
 * Outward depth from the outer face where the climb starts: the walker's capsule stands no closer
 * than its radius (0.3 m) to the body outside.
 */
export const STEP_OUT = 0.35
/** On foot within this depth of a passable doorway, heading in: the walker starts climbing in. */
export const ENTER_DEPTH = 0.45
/** Past this depth, the walker is out on the ground. */
export const EXIT_DEPTH = 0.5
/** The climb ends this far inside the wall's inner face. */
const STEP_IN = 0.3
/** Reach of the action key to a door: depth out of the outer face, and past the doorway's ends. */
const DOOR_REACH_OUT = 1.3
const DOOR_REACH_IN = 1.0
const DOOR_REACH_SIDE = 0.4
/** Clearance kept from an open hinged leaf standing at a doorway's end: the capsule's radius outside, and a margin. */
const LEAF_CLEARANCE = 0.36

/** Whether an open hinged leaf stands at the `side` end of opening `o`: nobody walks out that way. */
const leafAt = (o: OpeningSpec, side: 'from' | 'to'): boolean => o.leaves.some((l) => l.kind === 'hinge' && l.hinge === side && l[side] === o[side])

/** Inset of a doorway's `side` end: past a leaf standing there, the walker's radius otherwise. */
const endInset = (o: OpeningSpec, side: 'from' | 'to', r: number): number => (leafAt(o, side) ? LEAF_CLEARANCE : r)

/** Highest a foot outside can be under the floor and still step in (a lifted van's floor is about 1 m up). */
const MAX_RISE = 1.6

/**
 * The walker inside a vehicle: the walk state, in chassis space (feet position; yaw and pitch relative
 * to the chassis), so it rides along with the body whatever its pose.
 */
export interface CabinState extends WalkState {
  /** Feet height where the climb starts, chassis space: the ground the walker came in from. */
  ground: number
}

/** Climb share at `depth` out of an opening's wall: 0 on the ground outside, 1 on the floor. */
export const climbShare = (spec: InteriorSpec, o: OpeningSpec, depth: number): number =>
  smoothstep(STEP_OUT, innerDepth(spec, o.wall) - STEP_IN, depth)

/** Whether (x, z) is in the room proper, radius-inset: not in a doorway. */
const inRoom = (spec: InteriorSpec, x: number, z: number, r: number): boolean =>
  x >= spec.min.x + r - 1e-6 && x <= spec.max.x - r + 1e-6 && z >= spec.min.z + r - 1e-6 && z <= spec.max.z - r + 1e-6

/** Opening whose doorway (out of the room) holds (x, z), or -1. */
export const doorwayAt = (spec: InteriorSpec, x: number, z: number): number => {
  if (inRoom(spec, x, z, CABIN_RADIUS)) return -1
  for (let i = 0; i < spec.openings.length; i++) {
    const o = spec.openings[i]!
    const c = wallCoords(spec, o.wall, x, z)
    if (c.along >= o.from && c.along <= o.to && c.depth >= innerDepth(spec, o.wall) - CABIN_RADIUS - 1e-6) return i
  }
  return -1
}

/** Climb share where the walker stands: 1 in the room. */
export const cabinClimb = (spec: InteriorSpec, x: number, z: number): number => {
  const i = doorwayAt(spec, x, z)
  if (i < 0) return 1
  const o = spec.openings[i]!
  return climbShare(spec, o, wallCoords(spec, o.wall, x, z).depth)
}

interface Rect {
  x0: number
  x1: number
  z0: number
  z1: number
}
const scratchRect: Rect = { x0: 0, x1: 0, z0: 0, z1: 0 }

/** Doorway of opening `o` as a chassis XZ rect, radius-inset along the wall, from the room to `EXIT_DEPTH` out. */
const doorwayRect = (spec: InteriorSpec, o: OpeningSpec, r: number, out: Rect): Rect => {
  const lo = o.from + endInset(o, 'from', r)
  const hi = o.to - endInset(o, 'to', r)
  if (o.wall === 'rear') {
    out.x0 = lo
    out.x1 = hi
    out.z0 = spec.max.z - r
    out.z1 = spec.outer.rear + EXIT_DEPTH
  } else {
    out.z0 = lo
    out.z1 = hi
    out.x0 = o.wall === 'right' ? spec.max.x - r : spec.outer.left - EXIT_DEPTH
    out.x1 = o.wall === 'right' ? spec.outer.right + EXIT_DEPTH : spec.min.x + r
  }
  return out
}

const clampToRect = (x: number, z: number, r: Rect, out: { x: number; z: number }): number => {
  out.x = x < r.x0 ? r.x0 : x > r.x1 ? r.x1 : x
  out.z = z < r.z0 ? r.z0 : z > r.z1 ? r.z1 : z
  return (out.x - x) ** 2 + (out.z - z) ** 2
}

const best = { x: 0, z: 0 }
const candidate = { x: 0, z: 0 }

/** Nearest point to (x, z) the walker may stand on: the room or a passable doorway. Into `best`; returns the squared distance. */
const nearestFree = (spec: InteriorSpec, doors: Doors, x: number, z: number): number => {
  const r = CABIN_RADIUS
  scratchRect.x0 = spec.min.x + r
  scratchRect.x1 = spec.max.x - r
  scratchRect.z0 = spec.min.z + r
  scratchRect.z1 = spec.max.z - r
  let d = clampToRect(x, z, scratchRect, best)
  for (let i = 0; i < spec.openings.length && d > 0; i++) {
    if (!doors.passable(i)) continue
    const di = clampToRect(x, z, doorwayRect(spec, spec.openings[i]!, r, scratchRect), candidate)
    if (di < d) {
      d = di
      best.x = candidate.x
      best.z = candidate.z
    }
  }
  return d
}

/** Pushes (best.x, best.z) out of the box at (`bx`, `bz`) of half sizes (`hx`, `hz`), the walker's radius clear of it. */
const pushOutOfBox = (bx: number, bz: number, hx: number, hz: number): void => {
  const r = CABIN_RADIUS
  const cx = Math.max(bx - hx, Math.min(best.x, bx + hx))
  const cz = Math.max(bz - hz, Math.min(best.z, bz + hz))
  const dx = best.x - cx
  const dz = best.z - cz
  const d2 = dx * dx + dz * dz
  if (d2 >= r * r) return
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2)
    best.x = cx + (dx / d) * r
    best.z = cz + (dz / d) * r
    return
  }
  // Center inside the box: out through the nearest face.
  const px = hx + r - Math.abs(best.x - bx)
  const pz = hz + r - Math.abs(best.z - bz)
  if (px < pz) best.x = bx + Math.sign(best.x - bx || 1) * (hx + r)
  else best.z = bz + Math.sign(best.z - bz || 1) * (hz + r)
}

/** Thickness of a closed fixture door as the walker meets it. */
const FIXTURE_DOOR_HALF = 0.03
/** A fixture door opened this far lets the walker through. */
const FIXTURE_PASS = 0.8

/** Pushes (best.x, best.z) out of the obstacles and the fixture doors still shut. */
const pushOutOfObstacles = (spec: InteriorSpec, doors: Doors): void => {
  for (const b of spec.obstacles) pushOutOfBox(b.center.x, b.center.z, b.size.x / 2, b.size.z / 2)
  spec.fixtures?.forEach((f, i) => {
    if (doors.fixtureProgress[i]! >= FIXTURE_PASS) return
    pushOutOfBox((f.pivot.x + f.end.x) / 2, (f.pivot.z + f.end.z) / 2, Math.max(Math.abs(f.end.x - f.pivot.x) / 2, FIXTURE_DOOR_HALF), Math.max(Math.abs(f.end.z - f.pivot.z) / 2, FIXTURE_DOOR_HALF))
  })
}

/** Feet height at (x, z): the floor in the room, on the step's curve in a doorway. */
const feetHeight = (spec: InteriorSpec, s: CabinState, x: number, z: number): number => lerp(s.ground, spec.floor, cabinClimb(spec, x, z))

/**
 * Moves the walker by `desired` (chassis XZ) inside the room and its passable doorways, around the
 * furniture; the feet follow the floor, or the step in a doorway. Blocked motion cancels the matching
 * velocity. Returns true when the move takes the walker out: `s.position` is then where it stands
 * outside, chassis space.
 */
export const moveCabin = (s: CabinState, desired: Vec3, spec: InteriorSpec, doors: Doors): boolean => {
  const p = s.position
  const tx = p.x + desired.x
  const tz = p.z + desired.z
  const off = nearestFree(spec, doors, tx, tz)
  // Out past the doorway's end, or sideways out of it where the walker stands clear of the body.
  for (let i = 0; i < spec.openings.length; i++) {
    if (!doors.passable(i)) continue
    const o = spec.openings[i]!
    const c = wallCoords(spec, o.wall, tx, tz)
    const along = c.along >= o.from - CABIN_RADIUS && c.along <= o.to + CABIN_RADIUS
    // Sideways out, past an end with no open leaf standing there.
    const side = c.along < o.from + CABIN_RADIUS ? 'from' : c.along > o.to - CABIN_RADIUS ? 'to' : null
    const sideways = off > 1e-8 && c.depth >= STEP_OUT && side !== null && !leafAt(o, side)
    if (along && (c.depth >= EXIT_DEPTH || sideways)) {
      p.x = tx
      p.z = tz
      p.y = lerp(s.ground, spec.floor, climbShare(spec, o, c.depth))
      return true
    }
  }
  pushOutOfObstacles(spec, doors)
  // A push may have moved the walker out of the free space: back in (obstacles stand in the room).
  nearestFree(spec, doors, best.x, best.z)
  if (Math.abs(best.x - p.x) < Math.abs(desired.x) - 1e-6) s.velocity.x = 0
  if (Math.abs(best.z - p.z) < Math.abs(desired.z) - 1e-6) s.velocity.z = 0
  p.x = best.x
  p.z = best.z
  p.y = feetHeight(spec, s, p.x, p.z)
  s.velocity.y = 0
  s.grounded = true
  return false
}

/**
 * Opening the walker on foot steps into, or -1: `feet` in chassis space, (`dx`, `dz`) its move this
 * frame in chassis space. A passable doorway, within `ENTER_DEPTH` of it, heading in.
 */
export const enteringOpening = (spec: InteriorSpec, doors: Doors, feet: Vec3, dx: number, dz: number): number => {
  if (feet.y > spec.floor + 0.3 || feet.y < spec.floor - MAX_RISE) return -1
  for (let i = 0; i < spec.openings.length; i++) {
    if (!doors.passable(i)) continue
    const o = spec.openings[i]!
    const c = wallCoords(spec, o.wall, feet.x, feet.z)
    if (c.depth > ENTER_DEPTH || c.depth < 0) continue
    if (c.along < o.from + endInset(o, 'from', CABIN_RADIUS) || c.along > o.to - endInset(o, 'to', CABIN_RADIUS)) continue
    // Heading in: the move's outward component is negative.
    const inward = -wallCoords(spec, o.wall, feet.x + dx, feet.z + dz).depth + c.depth
    if (inward > 0) return i
  }
  return -1
}

/**
 * Door whose leaves are in reach of the action key from chassis point (x, z), or -1: from outside,
 * within `DOOR_REACH_OUT` of the wall; from inside (`inside`), within `DOOR_REACH_IN` of it. The nearest.
 */
export const doorInReach = (spec: InteriorSpec, x: number, z: number, inside: boolean): number => {
  let found = -1
  let nearest = Infinity
  for (let i = 0; i < spec.openings.length; i++) {
    const o = spec.openings[i]!
    const c = wallCoords(spec, o.wall, x, z)
    if (c.along < o.from - DOOR_REACH_SIDE || c.along > o.to + DOOR_REACH_SIDE) continue
    const reach = inside ? c.depth >= innerDepth(spec, o.wall) - DOOR_REACH_IN && c.depth <= EXIT_DEPTH : c.depth >= 0 && c.depth <= DOOR_REACH_OUT
    if (!reach) continue
    const d = Math.hypot(c.along - (o.from + o.to) / 2, c.depth)
    if (d < nearest) {
      nearest = d
      found = i
    }
  }
  return found
}

/** Whether the helm is in reach of chassis point (x, z) inside. */
export const helmInReach = (spec: InteriorSpec, x: number, z: number): boolean =>
  spec.helm !== undefined && Math.hypot(x - spec.helm.x, z - spec.helm.z) <= spec.helm.reach

/** What the action key does inside at (x, z): a door, a switch, a fixture door (indices), the folding seats, the helm, or nothing. */
export type CabinUse =
  | { kind: 'door'; opening: number }
  | { kind: 'switch'; index: number }
  | { kind: 'fixture'; index: number }
  | { kind: 'convert' }
  | { kind: 'helm' }
  | null

/** How near a fixture door's middle, or the folding seats, the walker must be (m). */
export const FIXTURE_REACH = 0.85
export const CONVERT_REACH = 1.1

/**
 * The nearest in reach inside of the doors, the switches and the helm. A door the walker stands in
 * cannot be closed: not offered then.
 */
export const cabinUse = (spec: InteriorSpec, doors: Doors, x: number, z: number): CabinUse => {
  let best: CabinUse = null
  let nearest = Infinity
  const door = doorInReach(spec, x, z, true)
  if (door >= 0 && !(doors.open[door] && doorwayAt(spec, x, z) === door)) {
    const o = spec.openings[door]!
    const c = wallCoords(spec, o.wall, x, z)
    nearest = Math.hypot(c.along - (o.from + o.to) / 2, c.depth - innerDepth(spec, o.wall))
    best = { kind: 'door', opening: door }
  }
  spec.switches?.forEach((s, index) => {
    const d = Math.hypot(x - s.at.x, z - s.at.z)
    if (d <= s.reach && d < nearest) {
      nearest = d
      best = { kind: 'switch', index }
    }
  })
  spec.fixtures?.forEach((f, index) => {
    const d = Math.hypot(x - (f.pivot.x + f.end.x) / 2, z - (f.pivot.z + f.end.z) / 2)
    if (d <= FIXTURE_REACH && d < nearest) {
      nearest = d
      best = { kind: 'fixture', index }
    }
  })
  if (spec.convert) {
    const d = Math.hypot(x - spec.convert.at.x, z - spec.convert.at.z)
    if (d <= CONVERT_REACH && d < nearest) {
      nearest = d
      best = { kind: 'convert' }
    }
  }
  if (helmInReach(spec, x, z) && Math.hypot(x - spec.helm!.x, z - spec.helm!.z) < nearest) best = { kind: 'helm' }
  return best
}
