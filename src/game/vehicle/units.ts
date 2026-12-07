import { PROD_IDS, VEHICLES, VEHICLE_IDS, type VehicleId } from './vehicleConfig'

/**
 * One vehicle on the map: its model and its number among that model's ones (`pickup:1`). Everything a vehicle owns
 * (fit, paint, fuel, damage, winches, cargo, trip) is keyed by it; what its model defines (spec, looks, colliders) stays
 * keyed by the `VehicleId`, read through `modelOf`.
 */
export type VehicleUnitId = `${VehicleId}:${UnitNumber}`

/**
 * How many vehicles (or trailers) of one model the map can hold. A closed list, so a per-vehicle table reads as present
 * (`noUncheckedIndexedAccess`): every table is built over `VEHICLE_UNITS`, a unit added later goes into them all.
 */
export type UnitNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9

const models = new Map<string, VehicleId>()

/** The `n`th vehicle of `model`. */
export const vehicleUnit = (model: VehicleId, n: UnitNumber = 1): VehicleUnitId => {
  const unit: VehicleUnitId = `${model}:${n}`
  models.set(unit, model)
  return unit
}

/** The model of a vehicle on the map; a table lookup, no allocation once the unit is known. */
export const modelOf = (unit: VehicleUnitId): VehicleId => {
  let model = models.get(unit)
  if (model === undefined) {
    model = unit.slice(0, unit.lastIndexOf(':')) as VehicleId
    models.set(unit, model)
  }
  return model
}

/** Whether a unit id (of a vehicle or a trailer) names a vehicle. */
export const isVehicleUnit = (unit: string): unit is VehicleUnitId => models.has(unit) || unit.slice(0, unit.lastIndexOf(':')) in VEHICLES

/** Its number among the vehicles of its model. */
export const unitNumber = (unit: VehicleUnitId): UnitNumber => Number(unit.slice(unit.lastIndexOf(':') + 1)) as UnitNumber

/** Every vehicle there is: one of each model for now, in `VEHICLE_IDS` order. */
export const VEHICLE_UNITS: readonly VehicleUnitId[] = VEHICLE_IDS.map((id) => vehicleUnit(id))
/** The drawn ones, in the same order. */
export const PROD_UNITS: readonly VehicleUnitId[] = PROD_IDS.map((id) => vehicleUnit(id))

/** A table with one entry per vehicle, built once. */
export const perVehicle = <T>(make: (unit: VehicleUnitId, model: VehicleId) => T): Record<VehicleUnitId, T> =>
  Object.fromEntries(VEHICLE_UNITS.map((u) => [u, make(u, modelOf(u))])) as Record<VehicleUnitId, T>
