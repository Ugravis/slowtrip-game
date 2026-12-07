import { Doors, type InteriorSpec } from '@/game/interior'
import { TRAILER_UNITS, type TrailerUnitId } from '@/game/trailer'
import { VEHICLE_UNITS, isVehicleUnit, type VehicleUnitId } from '@/game/vehicle'
import { trailerSpecs, vehicleSpecs } from './liveSpecs'

/** What can have a room inside: a vehicle or a trailer on the map (their model ids never clash). */
export type InteriorHost = VehicleUnitId | TrailerUnitId

/** The room inside `id`, if any. */
export const interiorOf = (id: InteriorHost): InteriorSpec | undefined => (isVehicleUnit(id) ? vehicleSpecs[id].interior : trailerSpecs[id as TrailerUnitId].interior)

/** Vehicles and trailers with a room the walker can step into. */
export const INTERIOR_HOSTS: InteriorHost[] = [...VEHICLE_UNITS, ...TRAILER_UNITS].filter((id) => interiorOf(id))

/** Doors of each room. Kept across hot updates, like the cargo holds. */
export const interiorDoors: Partial<Record<InteriorHost, Doors>> =
  import.meta.hot?.data.doors ?? Object.fromEntries(INTERIOR_HOSTS.map((id) => [id, new Doors(interiorOf(id)!)]))
if (import.meta.hot) import.meta.hot.data.doors = interiorDoors
