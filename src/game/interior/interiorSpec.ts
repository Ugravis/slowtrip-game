import type { Vec3 } from '@/game/core/math'

/** Body wall an opening is cut in: the sides run along Z, the rear along X. */
export type WallSide = 'left' | 'right' | 'rear'

/** An axis-aligned box, chassis space. */
export interface InteriorBox {
  center: Vec3
  size: Vec3
}

/**
 * A door leaf, closed in its opening. `from` / `to`: its span along the wall. slide: moves `travel` m
 * along the wall (signed), popped out of it first. hinge: swings `angle` rad outward about its `hinge`
 * edge. `window`: a pane centered on the leaf, `y` its center height (chassis space).
 */
export type DoorLeafSpec = { from: number; to: number; window?: { width: number; height: number; y: number } } & (
  | { kind: 'slide'; travel: number }
  | { kind: 'hinge'; hinge: 'from' | 'to'; angle: number }
)

/** A doorway in a wall and the leaves that close it, opened and closed together. */
export interface OpeningSpec {
  id: string
  wall: WallSide
  /** Span along the wall: Z on the sides, X at the rear. */
  from: number
  to: number
  /** Bottom of the leaves (the sill) and the lintel, chassis space. */
  bottom: number
  top: number
  /** false: the doorway only gives access (loading), the walker never steps through it. */
  walkThrough?: boolean
  leaves: DoorLeafSpec[]
}

export type FurnitureKind = 'wood' | 'fabric' | 'steel' | 'hob'

/**
 * A piece of fit-out: what it is drawn in, and `part`, the item of the layout it belongs to (a bed, the
 * kitchen...). `mode`: only there as day seating or as the night bed (see `InteriorSpec.convert`).
 */
export type FurnitureBox = InteriorBox & { kind: FurnitureKind; part?: string; mode?: 'day' | 'night' }

/**
 * A door inside the room (a shower's), swung by the garage only: closed it spans `pivot` to `end` (chassis
 * XZ) between `bottom` and `top`; open, it turns `swing` rad about the pivot (three.js sense, about Y).
 */
export interface FixtureDoor {
  id: string
  pivot: { x: number; z: number }
  end: { x: number; z: number }
  bottom: number
  top: number
  swing: number
}

/**
 * Something the action key turns on and off inside (a hob, a lamp): within `reach` of floor point `at`
 * (chassis XZ); `glow` lights up in `color` while on. `id` names it (`fixture.<id>`).
 */
export interface SwitchSpec {
  id: string
  at: { x: number; z: number }
  reach: number
  glow: InteriorBox[]
  color: string
}

/**
 * A room the walker can enter in a vehicle: a flat floor between the walls' inner faces, doorways in
 * the walls, furniture. Chassis space throughout (x right, z rear). Plain data: the scene draws it,
 * `cabinWalk` moves the walker in it.
 */
export interface InteriorSpec {
  floor: number
  ceiling: number
  /** Inner faces of the walls, the room's front edge in `min.z` (open to the cab). */
  min: { x: number; z: number }
  max: { x: number; z: number }
  /** Outer faces of the body, where the leaves close: left and right X, rear Z. */
  outer: { left: number; right: number; rear: number }
  openings: OpeningSpec[]
  /** What is drawn, by material. */
  furniture: FurnitureBox[]
  /** What the walker cannot walk through: furniture standing on the floor. */
  obstacles: InteriorBox[]
  switches?: SwitchSpec[]
  /** Doors inside the room, no collider: the garage swings them. */
  fixtures?: FixtureDoor[]
  /** Seats that fold into a bed (`mode` 'day' / 'night' furniture): where its dot goes, chassis space. */
  convert?: { at: Vec3 }
  /** Within `reach` of this floor point (chassis XZ), the action key takes the wheel. */
  helm?: { x: number; z: number; reach: number }
}

/** Along-wall coordinate and outward depth from the wall's outer face of a chassis point. */
export const wallCoords = (spec: InteriorSpec, wall: WallSide, x: number, z: number): { along: number; depth: number } => {
  if (wall === 'right') return { along: z, depth: x - spec.outer.right }
  if (wall === 'left') return { along: z, depth: spec.outer.left - x }
  return { along: x, depth: z - spec.outer.rear }
}

/** Chassis XZ point at `along` on the wall, `depth` out of its outer face, written into `out`. */
export const wallPoint = (spec: InteriorSpec, wall: WallSide, along: number, depth: number, out: { x: number; z: number }): { x: number; z: number } => {
  if (wall === 'right') {
    out.x = spec.outer.right + depth
    out.z = along
  } else if (wall === 'left') {
    out.x = spec.outer.left - depth
    out.z = along
  } else {
    out.x = along
    out.z = spec.outer.rear + depth
  }
  return out
}

/** Unit vectors of a wall in chassis XZ: along it (growing `along`) and out of it. */
export const wallAxes = (wall: WallSide): { ex: number; ez: number; nx: number; nz: number } =>
  wall === 'right' ? { ex: 0, ez: 1, nx: 1, nz: 0 } : wall === 'left' ? { ex: 0, ez: 1, nx: -1, nz: 0 } : { ex: 1, ez: 0, nx: 0, nz: 1 }

/** Depth of the wall's inner face from its outer one (negative: inside). */
export const innerDepth = (spec: InteriorSpec, wall: WallSide): number =>
  wall === 'right' ? spec.max.x - spec.outer.right : wall === 'left' ? spec.outer.left - spec.min.x : spec.max.z - spec.outer.rear

/** Leaf thickness, and its gap out of the body's outer face when closed (never coplanar with the shell). */
export const LEAF_THICKNESS = 0.04
export const LEAF_GAP = 0.025
/** How far a sliding leaf pops out of the wall before it slides. */
const SLIDE_POP = 0.07
/** Share of the opening run spent popping a sliding leaf out. */
const POP_SHARE = 0.2

export interface LeafPose {
  /** Pivot: the leaf's `from` edge (its hinge edge for a hinged leaf), at the wall, chassis XZ. */
  x: number
  z: number
  /** Rotation about Y of the leaf's frame, whose +X runs from the pivot across the leaf (three.js sense). */
  rotY: number
  /** Leaf width, along its frame's +X. */
  width: number
}

const ease = (t: number): number => t * t * (3 - 2 * t)

/** Where leaf `leaf` of `opening` stands, `progress` 0 closed to 1 open, written into `out`. */
export const leafPose = (spec: InteriorSpec, opening: OpeningSpec, leaf: DoorLeafSpec, progress: number, out: LeafPose): LeafPose => {
  const { ex, ez, nx, nz } = wallAxes(opening.wall)
  const width = leaf.to - leaf.from
  const depth = LEAF_GAP + LEAF_THICKNESS / 2
  out.width = width
  if (leaf.kind === 'slide') {
    const pop = SLIDE_POP * ease(Math.min(progress / POP_SHARE, 1))
    const slide = leaf.travel * ease(Math.max((progress - POP_SHARE) / (1 - POP_SHARE), 0))
    wallPoint(spec, opening.wall, leaf.from + slide, depth + pop, out)
    out.rotY = Math.atan2(-ez, ex)
    return out
  }
  // Hinged: the frame's +X points from the hinge across the leaf, turned outward by the swing.
  const sign = leaf.hinge === 'from' ? 1 : -1
  wallPoint(spec, opening.wall, leaf.hinge === 'from' ? leaf.from : leaf.to, depth, out)
  const a = leaf.angle * ease(progress)
  const vx = sign * ex * Math.cos(a) + nx * Math.sin(a)
  const vz = sign * ez * Math.cos(a) + nz * Math.sin(a)
  out.rotY = Math.atan2(-vz, vx)
  return out
}

/** Center (chassis space) and rotation about Y of leaf `leaf`'s box at `pose`: where its collider goes. */
export const leafBox = (opening: OpeningSpec, pose: LeafPose, out: { x: number; y: number; z: number; rotY: number }): typeof out => {
  out.x = pose.x + (Math.cos(pose.rotY) * pose.width) / 2
  out.y = (opening.top + opening.bottom) / 2
  out.z = pose.z - (Math.sin(pose.rotY) * pose.width) / 2
  out.rotY = pose.rotY
  return out
}

/** Floor plate thickness, its top just under the floor (the walker's feet never sink in it). */
const FLOOR_PLATE = 0.02
const FLOOR_DROP = 0.002

/**
 * The room's floor as plates, chassis space: the room less the obstacles' footprints (no floor under
 * the furniture, nor under a driver's feet).
 */
export const floorPlates = (spec: InteriorSpec): InteriorBox[] => {
  let rects: Rect[] = [{ u0: spec.min.x, u1: spec.max.x, v0: spec.min.z, v1: spec.max.z }]
  for (const o of spec.obstacles)
    rects = subtractRect(rects, { u0: o.center.x - o.size.x / 2, u1: o.center.x + o.size.x / 2, v0: o.center.z - o.size.z / 2, v1: o.center.z + o.size.z / 2 })
  const y = spec.floor - FLOOR_DROP - FLOOR_PLATE / 2
  return rects.map((r) => ({ center: { x: (r.u0 + r.u1) / 2, y, z: (r.v0 + r.v1) / 2 }, size: { x: r.u1 - r.u0, y: FLOOR_PLATE, z: r.v1 - r.v0 } }))
}

/** A rectangle in some plane's (u, v) coordinates. */
export interface Rect {
  u0: number
  u1: number
  v0: number
  v1: number
}

const EPS = 1e-4

/** `rects` less `cut`: each split into up to four pieces around it. */
export const subtractRect = (rects: readonly Rect[], cut: Rect): Rect[] => {
  const out: Rect[] = []
  for (const r of rects) {
    if (cut.u0 >= r.u1 - EPS || cut.u1 <= r.u0 + EPS || cut.v0 >= r.v1 - EPS || cut.v1 <= r.v0 + EPS) {
      out.push(r)
      continue
    }
    const v0 = Math.max(r.v0, cut.v0)
    const v1 = Math.min(r.v1, cut.v1)
    if (v0 - r.v0 > EPS) out.push({ ...r, v1: v0 })
    if (r.v1 - v1 > EPS) out.push({ ...r, v0: v1 })
    if (cut.u0 - r.u0 > EPS) out.push({ u0: r.u0, u1: cut.u0, v0, v1 })
    if (r.u1 - cut.u1 > EPS) out.push({ u0: cut.u1, u1: r.u1, v0, v1 })
  }
  return out
}
