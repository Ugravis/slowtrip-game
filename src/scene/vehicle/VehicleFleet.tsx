import { useMemo, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { VEHICLES, footprint, spawnSlot, type VehicleId } from '@/game/vehicle'
import { useVehicleStore } from '@/state/vehicleStore'
import { HeadlightBeams } from './HeadlightBeams'
import { IndependentVehicleBody } from './IndependentVehicleBody'
import { SolidAxleVehicleBody } from './SolidAxleVehicleBody'

interface Props {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  chassisRefs: Record<VehicleId, RefObject<Group | null>>
  /** Only the active vehicle, its footprint centered on `spawn` instead of parked in its slot. */
  solo?: boolean
}

/**
 * Spawn point that puts a vehicle's footprint center on `spawn`: the vehicles add
 * their parking slot offset to the spawn they get, so take it back off.
 */
const centeredSpawn = (id: VehicleId, spawn: Vec3): Vec3 => {
  const { chassis } = spawnSlot(id)
  const print = footprint(VEHICLES[id].spec)
  return { x: spawn.x - chassis.x, y: spawn.y, z: spawn.z - chassis.z - (print.minZ + print.maxZ) / 2 }
}

/** Every drivable vehicle, or only the active one (`solo`); the active one is chosen in the vehicle store (Tab). */
export const VehicleFleet = ({ spawn, groundAt, chassisRefs, solo = false }: Props) => {
  const active = useVehicleStore((s) => s.active)
  const only = solo ? active : null
  const at = useMemo(() => (only ? centeredSpawn(only, spawn) : spawn), [only, spawn])
  const show = (id: VehicleId) => only === null || only === id
  return (
    <>
      {show('gt3') && <IndependentVehicleBody key="gt3" id="gt3" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.gt3} />}
      {show('sedan') && <IndependentVehicleBody key="sedan" id="sedan" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.sedan} />}
      {show('independent') && (
        <IndependentVehicleBody key="independent" id="independent" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.independent} />
      )}
      {show('solidAxle') && <SolidAxleVehicleBody key="solidAxle" id="solidAxle" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.solidAxle} />}
      {show('truck') && <SolidAxleVehicleBody key="truck" id="truck" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.truck} />}
      {show('military') && <SolidAxleVehicleBody key="military" id="military" spawn={at} groundAt={groundAt} chassisRef={chassisRefs.military} />}
      <HeadlightBeams chassisRefs={chassisRefs} />
    </>
  )
}
