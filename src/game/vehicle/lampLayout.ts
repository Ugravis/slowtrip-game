import type { Vec3 } from '@/game/core/math'
import { bodyBounds, type VehicleSpec } from './vehicleConfig'

/** Head lamps' spread from the center line and height, when the spec sets neither. */
export const LAMP_X = 0.62
export const LAMP_Y = 0.55
/** Round head lamp lens, facing ahead. */
export const HEAD_LAMP = { radius: 0.11, depth: 0.06 }

export interface LampBox {
  center: Vec3
  size: Vec3
}

/** Where a vehicle's lamps sit, chassis space: head lenses (none on a trailer), tail lenses, and the bar carrying them. */
export interface LampLayout {
  head: Vec3[]
  /** Rectangular head lens size, or null for the round `HEAD_LAMP`. */
  headSize: Vec3 | null
  tail: LampBox[]
  bar: LampBox | null
}

/**
 * Lamps flush with the body ends, or where `lamps` sets them; tail lamps on a bar across the frame end
 * (`tailLamps`) or as uprights either side of rear doors (`tailLampPillars`).
 */
export const lampLayout = (spec: VehicleSpec, tailOnly = false): LampLayout => {
  const { min, max } = bodyBounds(spec)
  const { lamps } = spec
  const front = lamps?.head.z ?? min.z
  const rear = lamps?.tail.z ?? max.z
  const lampY = lamps?.head.y ?? spec.lampY ?? LAMP_Y
  const lampX = lamps?.head.x ?? LAMP_X
  const tail = lamps?.tail ?? spec.tailLamps ?? { x: 0.75, y: lampY }
  const pillars = spec.tailLampPillars
  const sides = [-1, 1]
  return {
    head: tailOnly ? [] : sides.map((side) => ({ x: side * lampX, y: lampY, z: front })),
    headSize: lamps?.headSize ?? null,
    tail: sides.map((side) =>
      pillars
        ? { center: { x: side * pillars.x, y: pillars.y, z: rear }, size: { x: pillars.width ?? 0.1, y: pillars.height, z: 0.05 } }
        : { center: { x: side * tail.x, y: tail.y, z: rear }, size: { x: 0.22, y: 0.12, z: 0.05 } },
    ),
    bar: spec.tailLamps ? { center: { x: 0, y: tail.y, z: rear - 0.05 }, size: { x: tail.x * 2 + 0.1, y: 0.06, z: 0.05 } } : null,
  }
}
