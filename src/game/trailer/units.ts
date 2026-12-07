import type { UnitNumber } from '@/game/vehicle/units'
import { TRAILERS, TRAILER_IDS, type TrailerId } from './trailerConfig'

/**
 * One trailer on the map: its model and its number among that model's ones (`caravan:1`). What a trailer owns (fit,
 * cargo, winches, coupling) is keyed by it; what its model defines stays keyed by the `TrailerId`, read through
 * `trailerModelOf`.
 */
export type TrailerUnitId = `${TrailerId}:${UnitNumber}`

const models = new Map<string, TrailerId>()

/** The `n`th trailer of `model`. */
export const trailerUnit = (model: TrailerId, n: UnitNumber = 1): TrailerUnitId => {
  const unit: TrailerUnitId = `${model}:${n}`
  models.set(unit, model)
  return unit
}

/** The model of a trailer on the map; a table lookup, no allocation once the unit is known. */
export const trailerModelOf = (unit: TrailerUnitId): TrailerId => {
  let model = models.get(unit)
  if (model === undefined) {
    model = unit.slice(0, unit.lastIndexOf(':')) as TrailerId
    models.set(unit, model)
  }
  return model
}

/** Whether a unit id (of a vehicle or a trailer) names a trailer. */
export const isTrailerUnit = (unit: string): unit is TrailerUnitId => models.has(unit) || unit.slice(0, unit.lastIndexOf(':')) in TRAILERS

/** Its number among the trailers of its model. */
export const trailerNumber = (unit: TrailerUnitId): UnitNumber => Number(unit.slice(unit.lastIndexOf(':') + 1)) as UnitNumber

/** Every trailer there is: one of each model for now, in `TRAILER_IDS` order. */
export const TRAILER_UNITS: readonly TrailerUnitId[] = TRAILER_IDS.map((id) => trailerUnit(id))

/** A table with one entry per trailer, built once. */
export const perTrailer = <T>(make: (unit: TrailerUnitId, model: TrailerId) => T): Record<TrailerUnitId, T> =>
  Object.fromEntries(TRAILER_UNITS.map((u) => [u, make(u, trailerModelOf(u))])) as Record<TrailerUnitId, T>
