import type { Vec3 } from '@/game/core/math'

/** What holds the cable: a dedicated post, a prop strong enough to pull on, or another vehicle's tow point. */
export type AnchorKind = 'bollard' | 'rock' | 'stump' | 'tree' | 'towPoint'

/** The vehicle a tow point belongs to, and where it sits on its chassis. */
export interface AnchorCarrier {
  vehicle: string
  /** Tow point in chassis space. */
  mount: Vec3
}

/**
 * A point the winch cable can be hooked to. Static, it holds whatever the pull; on a vehicle
 * (`carrier`), it moves with the chassis and the pull acts on it too.
 * The strap wraps around a vertical post of `radius` centered on `position`, or around `outline`.
 */
export interface Anchor {
  id: string
  kind: AnchorKind
  /** Center of the strap, world space. */
  position: Vec3
  /** Strap wrap radius, in meters: the cable leaves the anchor this far from its center (the outline's farthest point when there is one). */
  radius: number
  /**
   * Irregular anchor (a boulder): its horizontal section at the strap height, a convex polygon
   * in order around it, as flat [x, z] pairs relative to `position`.
   */
  outline?: readonly number[]
  /** Tow point: the vehicle carrying it. `position` follows its chassis (see `placeTowAnchor`). */
  carrier?: AnchorCarrier
}

/** Grid cell size, in meters: about a cable length, so a query touches a handful of cells. */
const CELL = 32

const cellKey = (cx: number, cz: number): number => (cx + 0x8000) * 0x10000 + (cz + 0x8000)

/**
 * Every anchor of the map, bucketed in a coarse grid so a range query stays cheap
 * whatever the map's size. Maps (and later procedural props) register theirs.
 */
export class AnchorRegistry {
  private readonly cells = new Map<number, Anchor[]>()
  private readonly byId = new Map<string, Anchor>()

  get size(): number {
    return this.byId.size
  }

  add(anchor: Anchor): void {
    if (this.byId.has(anchor.id)) this.remove(anchor.id)
    this.byId.set(anchor.id, anchor)
    const key = cellKey(Math.floor(anchor.position.x / CELL), Math.floor(anchor.position.z / CELL))
    const cell = this.cells.get(key)
    if (cell) cell.push(anchor)
    else this.cells.set(key, [anchor])
  }

  remove(id: string): void {
    const anchor = this.byId.get(id)
    if (!anchor) return
    this.byId.delete(id)
    const key = cellKey(Math.floor(anchor.position.x / CELL), Math.floor(anchor.position.z / CELL))
    const cell = this.cells.get(key)
    if (!cell) return
    cell.splice(cell.indexOf(anchor), 1)
    if (cell.length === 0) this.cells.delete(key)
  }

  get(id: string): Anchor | undefined {
    return this.byId.get(id)
  }

  /** Anchors whose strap point lies within `range` of `from` (3D), written into `out`; returns how many. */
  query(from: Vec3, range: number, out: Anchor[]): number {
    out.length = 0
    const x0 = Math.floor((from.x - range) / CELL)
    const x1 = Math.floor((from.x + range) / CELL)
    const z0 = Math.floor((from.z - range) / CELL)
    const z1 = Math.floor((from.z + range) / CELL)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const cell = this.cells.get(cellKey(cx, cz))
        if (!cell) continue
        for (const a of cell) {
          const dx = a.position.x - from.x
          const dy = a.position.y - from.y
          const dz = a.position.z - from.z
          const reach = range + a.radius
          if (dx * dx + dy * dy + dz * dz <= reach * reach) out.push(a)
        }
      }
    }
    return out.length
  }
}

/** Props (boulders, stumps, trees) offered at once to a winch: the nearest ones, so the picker stays readable. */
export const MAX_PROP_CHOICES = 8

const isProp = (a: Anchor): boolean => a.kind === 'rock' || a.kind === 'stump' || a.kind === 'tree'

/**
 * Trims `list` in place to what a winch at `from` is offered: every bollard and tow point,
 * and the `max` props nearest `from`. Returns how many are left.
 */
export const nearestChoices = (list: Anchor[], from: Vec3, max = MAX_PROP_CHOICES): number => {
  const dist = (a: Anchor): number => (a.position.x - from.x) ** 2 + (a.position.y - from.y) ** 2 + (a.position.z - from.z) ** 2
  // Props last, nearest first: the cut then drops only the farthest props.
  list.sort((a, b) => (isProp(a) === isProp(b) ? (isProp(a) ? dist(a) - dist(b) : 0) : isProp(a) ? 1 : -1))
  let props = 0
  let n = 0
  for (const a of list) if (!isProp(a) || props++ < max) list[n++] = a
  list.length = n
  return n
}

/** Where the cable leaves the anchor, seen from `from`: on the strap, facing it. Written into `out`. */
export const anchorPoint = (anchor: Anchor, from: Vec3, out: Vec3): Vec3 => {
  const { position: c, radius, outline } = anchor
  const dx = from.x - c.x
  const dz = from.z - c.z
  if (outline) {
    // The outline's corner farthest toward the vehicle.
    let best = 0
    let bestDot = -Infinity
    for (let i = 0; i < outline.length; i += 2) {
      const dot = outline[i]! * dx + outline[i + 1]! * dz
      if (dot > bestDot) {
        bestDot = dot
        best = i
      }
    }
    out.x = c.x + outline[best]!
    out.y = c.y
    out.z = c.z + outline[best + 1]!
    return out
  }
  const d = Math.hypot(dx, dz)
  const k = d > 1e-6 ? radius / d : 0
  out.x = c.x + dx * k
  out.y = c.y
  out.z = c.z + dz * k
  return out
}

/** A tow point on a vehicle: a recovery point or tow eye another vehicle's winch cable hooks to. */
export interface TowPointSpec {
  /** Which face of the vehicle it stands out of; left is -X. */
  label: 'front' | 'rear' | 'left' | 'right'
  /** Where the shackle hooks, in chassis space. */
  mount: Vec3
}

/** The anchor of tow point `spec` on vehicle `vehicle`: a point, its position following the chassis. */
export const towAnchor = (vehicle: string, spec: TowPointSpec): Anchor => ({
  id: `tow-${vehicle}-${spec.label}`,
  kind: 'towPoint',
  position: { ...spec.mount },
  radius: 0,
  // A copy: a slewing house moves it (see `swingPoint`).
  carrier: { vehicle, mount: { ...spec.mount } },
})
