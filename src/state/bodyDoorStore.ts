import { DoorSet, VEHICLE_UNITS, driverDoor, type VehicleUnitId } from '@/game/vehicle'
import { vehicleSpecs } from './liveSpecs'

/** Vehicles whose body doors the walker swings (looks only, see `VehicleDoorSpec`). */
export const DOOR_HOSTS: VehicleUnitId[] = VEHICLE_UNITS.filter((id) => vehicleSpecs[id].doors?.length)

/** Each one's doors, opening or shut. Kept across hot updates, like the room doors. */
export const bodyDoors: Partial<Record<VehicleUnitId, DoorSet>> =
  import.meta.hot?.data.bodyDoors ?? Object.fromEntries(DOOR_HOSTS.map((id) => [id, new DoorSet(vehicleSpecs[id].doors!)]))
if (import.meta.hot) import.meta.hot.data.bodyDoors = bodyDoors

/** Index of each one's driver door in its `DoorSet`. */
export const driverDoors: Partial<Record<VehicleUnitId, number>> = Object.fromEntries(
  DOOR_HOSTS.map((id) => [id, driverDoor(vehicleSpecs[id].doors!, vehicleSpecs[id].cockpit.hip)]),
)
