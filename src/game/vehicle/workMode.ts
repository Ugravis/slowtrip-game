import { Tipper } from '@/game/mechanism'
import { swingRingOf } from './slew'
import type { VehicleSpec } from './vehicleConfig'

/** Whether A switches the vehicle into a work mode (or locks its turret): a slewing ring or a dump bed. */
export const hasWorkMode = (spec: VehicleSpec): boolean => swingRingOf(spec) !== null || spec.tipper !== undefined

/** The vehicle's dump bed, down, its gate latched; null without one. */
export const createTipper = (spec: VehicleSpec): Tipper | null => {
  const t = spec.tipper
  if (!t) return null
  const gate = t.gate && spec.body[t.gate.body]
  // The gate's hinge down to its bottom edge.
  return new Tipper(t, gate ? t.gate!.hinge.y - (gate.center.y - gate.halfExtents.y) : 1)
}
