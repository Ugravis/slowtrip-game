import { RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { IndependentVehicle, modelOf, type IndependentSpec, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { useVehicleStore, vehicleDamage, vehicleIgnition } from '@/state/vehicleStore'
import { useVehicleLoop } from './useVehicleLoop'
import { BodyCollider, BodyShell, bodyColliderArgs } from './BodyShell'
import { Driveline } from './Driveline'
import { CargoBayView } from './CargoBayView'
import { InteriorView } from './InteriorView'
import { vehicleCargo } from '@/state/cargoStore'
import { FuelTankView } from './FuelTankView'
import { VehicleHeadlights } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { WinchView } from './WinchView'
import { IndependentRig } from './IndependentRig'
import { CockpitView } from './CockpitView'
import { vehicleSpecs } from '@/state/liveSpecs'

interface Props {
  id: VehicleUnitId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  /** Visual root following the interpolated chassis transform; read by the chase camera. */
  chassisRef: RefObject<Group | null>
}

/** Independent-suspension vehicle: one chassis body, four raycast coil-overs (see IndependentVehicle). */
export const IndependentVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = vehicleSpecs[id] as IndependentSpec
  const bodyColliders = useMemo(() => bodyColliderArgs(spec), [spec])
  const bodyRef = useRef<RapierRigidBody>(null)
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[id].lights)
  // A garage layout swaps `spec.interior`: redraw with it.
  useFitStore((s) => s.vehicles[id].layout)

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const s = new IndependentVehicle(world, rapier, body, spec, useDebugStore.getState().vehicle[modelOf(id)])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
  }, [world, rapier, id, spec])

  const spawnPosition = useVehicleLoop(id, sim, spawn, groundAt)
  const initial = spawnPosition()

  return (
    <RigidBody ref={bodyRef} colliders={false} position={[initial.x, initial.y, initial.z]} ccd>
      {bodyColliders.map((c, i) => (
        <BodyCollider key={i} volume={c} density={0} friction={0.6} />
      ))}
      <group ref={chassisRef}>
        <BodyShell spec={spec} />
        <VehicleHeadlights id={id} spec={spec} on={lights} />
        <FuelTankView id={id} spec={spec} />
        <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
        {spec.interior && <InteriorView id={id} spec={spec.interior} body={bodyRef} />}
        {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
        <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} />
        <VehicleHitch id={id} />
        <IndependentRig spec={spec} sim={sim} />
        <CockpitView id={id} cockpit={vehicleSpecs[id].cockpit} sim={sim} />
        <Driveline spec={spec} sim={sim} chassisRef={chassisRef} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
      </group>
    </RigidBody>
  )
}
