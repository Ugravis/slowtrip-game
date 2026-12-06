import { CuboidCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { TrackedVehicle, VEHICLES, type TrackedSpec, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { useVehicleStore, vehicleDamage, vehicleIgnition } from '@/state/vehicleStore'
import { useVehicleLoop } from './useVehicleLoop'
import { BodyShell, bodyColliderArgs } from './BodyShell'
import { CargoBayView } from './CargoBayView'
import { InteriorView } from './InteriorView'
import { vehicleCargo } from '@/state/cargoStore'
import { FuelTankView } from './FuelTankView'
import { VehicleHeadlights } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { WinchView } from './WinchView'
import { TrackedRig } from './TrackedRig'
import { CockpitView } from './CockpitView'
import { metal } from './materials'

const SWING_RING_MATERIAL = metal('#3a3f45', 0.6)

interface Props {
  id: VehicleId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  /** Visual root following the interpolated chassis transform; read by the chase camera. */
  chassisRef: RefObject<Group | null>
}

/** Tracked vehicle: one chassis body, road wheels sprung from it, belts around them (see TrackedVehicle). */
export const TrackedVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = VEHICLES[id].spec as TrackedSpec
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
    const s = new TrackedVehicle(world, rapier, body, spec, useDebugStore.getState().vehicle[id])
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
        <CuboidCollider key={i} args={c.args} position={c.position} density={0} friction={0.6} />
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
        <TrackedRig spec={spec} sim={sim} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
        <CockpitView id={id} cockpit={VEHICLES[id].spec.cockpit} sim={sim} />
        {spec.swingRing && (
          <mesh position={[0, spec.swingRing.y, 0]} material={SWING_RING_MATERIAL}>
            <cylinderGeometry args={[spec.swingRing.radius, spec.swingRing.radius, spec.swingRing.height, 32]} />
          </mesh>
        )}
      </group>
    </RigidBody>
  )
}
