import { useMemo, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { VEHICLES, footprint, spawnSlot, type VehicleId } from '@/game/vehicle'
import { useVehicleStore } from '@/state/vehicleStore'
import { HeadlightBeams } from './HeadlightBeams'
import { ArticulatedVehicleBody } from './ArticulatedVehicleBody'
import { IndependentVehicleBody } from './IndependentVehicleBody'
import { TrackedVehicleBody } from './TrackedVehicleBody'
import { SolidAxleVehicleBody } from './SolidAxleVehicleBody'
import { VehiclePaint } from './VehiclePaint'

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

/** The open map's vehicles, or only the active one (`solo`); the active one is chosen in the vehicle store (Tab). */
export const VehicleFleet = ({ spawn, groundAt, chassisRefs, solo = false }: Props) => {
  const active = useVehicleStore((s) => s.active)
  const fleet = useVehicleStore((s) => s.fleet)
  const only = solo ? active : null
  const at = useMemo(() => (only ? centeredSpawn(only, spawn) : spawn), [only, spawn])
  const show = (id: VehicleId) => only === null || only === id
  return (
    <>
      {fleet.filter(show).map((id) => {
        const { spec } = VEHICLES[id]
        const kind = spec.kind
        const Body =
          kind === 'independent' ? (spec.articulation ? ArticulatedVehicleBody : IndependentVehicleBody) : kind === 'tracked' ? TrackedVehicleBody : SolidAxleVehicleBody
        return (
          <VehiclePaint key={id} id={id}>
            <Body id={id} spawn={at} groundAt={groundAt} chassisRef={chassisRefs[id]} />
          </VehiclePaint>
        )
      })}
      <HeadlightBeams chassisRefs={chassisRefs} />
    </>
  )
}
