import { TRAILERS, perTrailer, type TrailerDefinition, type TrailerUnitId } from '@/game/trailer'
import { VEHICLES, perVehicle, type VehicleDefinition, type VehicleUnitId } from '@/game/vehicle'

/**
 * Each vehicle's own spec: its model's, copied once (shallow), so a fit-out layout (mass, room, bay) changes one
 * vehicle, never its model nor the other vehicles of that model. The physics and the scene read this one; what only
 * the model defines (tuning, tier, looks) is read from `VEHICLES[modelOf(unit)]`. Kept across hot updates.
 */
export const vehicleSpecs: Record<VehicleUnitId, VehicleDefinition['spec']> = import.meta.hot?.data.vehicleSpecs ?? perVehicle((_, model) => ({ ...VEHICLES[model].spec }))
if (import.meta.hot) import.meta.hot.data.vehicleSpecs = vehicleSpecs

/** Each trailer's own spec, as `vehicleSpecs`. */
export const trailerSpecs: Record<TrailerUnitId, TrailerDefinition['spec']> = import.meta.hot?.data.trailerSpecs ?? perTrailer((_, model) => ({ ...TRAILERS[model].spec }))
if (import.meta.hot) import.meta.hot.data.trailerSpecs = trailerSpecs
