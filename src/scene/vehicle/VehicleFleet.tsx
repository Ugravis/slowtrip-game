import type { RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import type { VehicleId } from '@/game/vehicle'
import { HeadlightBeams } from './HeadlightBeams'
import { IndependentVehicleBody } from './IndependentVehicleBody'
import { SolidAxleVehicleBody } from './SolidAxleVehicleBody'

interface Props {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  chassisRefs: Record<VehicleId, RefObject<Group | null>>
}

/** Every drivable vehicle; the active one is chosen in the vehicle store (Tab). */
export const VehicleFleet = ({ spawn, groundAt, chassisRefs }: Props) => (
  <>
    <IndependentVehicleBody id="gt3" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.gt3} />
    <IndependentVehicleBody id="sedan" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.sedan} />
    <IndependentVehicleBody id="independent" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.independent} />
    <SolidAxleVehicleBody id="solidAxle" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.solidAxle} />
    <SolidAxleVehicleBody id="truck" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.truck} />
    <SolidAxleVehicleBody id="military" spawn={spawn} groundAt={groundAt} chassisRef={chassisRefs.military} />
    <HeadlightBeams chassisRefs={chassisRefs} />
  </>
)
