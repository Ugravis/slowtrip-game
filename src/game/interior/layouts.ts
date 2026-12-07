import type { CargoBaySpec } from '@/game/cargo'
import { CAMPER_LAYOUTS } from './camperFitout'
import { CARAVAN_LAYOUTS } from './caravanFitout'
import type { TrailerId } from '@/game/trailer'
import type { VehicleId } from '@/game/vehicle'
import type { FurnitureKind, InteriorSpec } from './interiorSpec'

/** A vehicle or trailer model: layouts are listed per model, worn per vehicle. */
export type LayoutHost = VehicleId | TrailerId

/**
 * One way to fit out a room: its furniture and obstacles, the load bay it leaves, and its own weight.
 * Plain data, swapped in the garage; the factory layout is the first of its host's list.
 */
export interface FitoutLayout {
  id: string
  interior: InteriorSpec
  cargo: CargoBaySpec
  /** Weight of the whole fit-out, kg (on top of the host's `BARE_MASS`). */
  mass: number
}

/** Layouts per host (vehicle or trailer id) that has a room: the factory one first. */
export const FITOUT_LAYOUTS: Readonly<Partial<Record<LayoutHost, readonly FitoutLayout[]>>> = {
  van4x4: CAMPER_LAYOUTS,
  caravan: CARAVAN_LAYOUTS,
}

/** Mass of each host without any fit-out, kg: a layout's `mass` is added to it. */
export const BARE_MASS: Readonly<Partial<Record<LayoutHost, number>>> = { van4x4: 1840, caravan: 2620 }

/** The layouts `host` may wear: empty when its room has no alternative. */
export const layoutsOf = (host: LayoutHost): readonly FitoutLayout[] => FITOUT_LAYOUTS[host] ?? []

/** The layout a host leaves the factory with, if it has any. */
export const defaultLayout = (host: LayoutHost): FitoutLayout | undefined => FITOUT_LAYOUTS[host]?.[0]

/** What `layout` holds, in drawing order: each tagged `part` once. */
export const layoutParts = (layout: FitoutLayout): string[] => {
  const seen = new Set<string>()
  for (const f of layout.interior.furniture) if (f.part) seen.add(f.part)
  return [...seen]
}

/** A box of the plan, in plan meters: x runs to the front of the vehicle, y to its right side. */
export interface PlanRect {
  x: number
  y: number
  w: number
  h: number
  kind: FurnitureKind
  part?: string
  /** Hangs above the floor (a wall cupboard): drawn lighter. */
  raised: boolean
}

export interface LayoutPlan {
  /** The room's inner outline. */
  room: { x: number; y: number; w: number; h: number }
  rects: PlanRect[]
  /** Doorways, as segments along the wall in plan meters. */
  doors: { x1: number; y1: number; x2: number; y2: number }[]
}

/** Height over the floor above which a box is a wall unit, not floor furniture. */
const RAISED = 1

/**
 * The room seen from above, front of the vehicle to the right (as the blueprints): plan x = -chassis z,
 * plan y = chassis x. Doorways are marked where they cut the walls.
 */
export const layoutPlan = (spec: InteriorSpec): LayoutPlan => {
  const room = { x: -spec.max.z, y: spec.min.x, w: spec.max.z - spec.min.z, h: spec.max.x - spec.min.x }
  // By day: the night bed's boxes are not drawn.
  const rects = spec.furniture.filter((f) => f.mode !== 'night').map((f) => ({
    x: -(f.center.z + f.size.z / 2),
    y: f.center.x - f.size.x / 2,
    w: f.size.z,
    h: f.size.x,
    kind: f.kind,
    part: f.part,
    raised: f.center.y - f.size.y / 2 > RAISED,
  }))
  const doors = spec.openings.map((o) => {
    if (o.wall === 'rear') return { x1: -spec.max.z, y1: o.from, x2: -spec.max.z, y2: o.to }
    const y = o.wall === 'right' ? spec.max.x : spec.min.x
    return { x1: -o.to, y1: y, x2: -o.from, y2: y }
  })
  return { room, rects, doors }
}
