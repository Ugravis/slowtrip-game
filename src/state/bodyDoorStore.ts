import { DoorSet, VEHICLES, VEHICLE_IDS, driverDoor, type VehicleId } from '@/game/vehicle'

/** Vehicles whose body doors the walker swings (looks only, see `VehicleDoorSpec`). */
export const DOOR_HOSTS: VehicleId[] = VEHICLE_IDS.filter((id) => VEHICLES[id].spec.doors?.length)

/** Each one's doors, opening or shut. Kept across hot updates, like the room doors. */
export const bodyDoors: Partial<Record<VehicleId, DoorSet>> =
  import.meta.hot?.data.bodyDoors ?? Object.fromEntries(DOOR_HOSTS.map((id) => [id, new DoorSet(VEHICLES[id].spec.doors!)]))
if (import.meta.hot) import.meta.hot.data.bodyDoors = bodyDoors

/** Index of each one's driver door in its `DoorSet`. */
export const driverDoors: Partial<Record<VehicleId, number>> = Object.fromEntries(
  DOOR_HOSTS.map((id) => [id, driverDoor(VEHICLES[id].spec.doors!, VEHICLES[id].spec.cockpit.hip)]),
)
