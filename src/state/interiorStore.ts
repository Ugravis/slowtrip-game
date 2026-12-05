import { Doors, type InteriorSpec } from '@/game/interior'
import { TRAILERS, TRAILER_IDS, type TrailerId } from '@/game/trailer'
import { VEHICLES, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'

/** What can have a room inside: a vehicle or a trailer (their ids never clash). */
export type InteriorHost = VehicleId | TrailerId

/** The room inside `id`, if any. */
export const interiorOf = (id: InteriorHost): InteriorSpec | undefined =>
  id in VEHICLES ? VEHICLES[id as VehicleId].spec.interior : TRAILERS[id as TrailerId].spec.interior

/** Vehicles and trailers with a room the walker can step into. */
export const INTERIOR_HOSTS: InteriorHost[] = [...VEHICLE_IDS, ...TRAILER_IDS].filter((id) => interiorOf(id))

/** Doors of each room. Kept across hot updates, like the cargo holds. */
export const interiorDoors: Partial<Record<InteriorHost, Doors>> =
  import.meta.hot?.data.doors ?? Object.fromEntries(INTERIOR_HOSTS.map((id) => [id, new Doors(interiorOf(id)!)]))
if (import.meta.hot) import.meta.hot.data.doors = interiorDoors
