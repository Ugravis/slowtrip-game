import { CuboidCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { IndependentVehicle, VEHICLES, type IndependentSpec, type VehicleSim } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { useVehicleLoop } from './useVehicleLoop'
import { BodyShell, bodyColliderArgs } from './BodyShell'
import { Driveline } from './Driveline'
import { Headlights } from './Headlights'
import { IndependentRig } from './IndependentRig'

const ID = 'independent'
const SPEC = VEHICLES[ID].spec as IndependentSpec
const BODY_COLLIDERS = bodyColliderArgs(SPEC)

interface Props {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  /** Visual root following the interpolated chassis transform; read by the chase camera. */
  chassisRef: RefObject<Group | null>
}

/** Independent-suspension 4x4: one chassis body, four raycast coil-overs (see IndependentVehicle). */
export const IndependentVehicleBody = ({ spawn, groundAt, chassisRef }: Props) => {
  const bodyRef = useRef<RapierRigidBody>(null)
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[ID].lights)

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const s = new IndependentVehicle(world, rapier, body, SPEC, useDebugStore.getState().vehicle[ID])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
  }, [world, rapier])

  const spawnPosition = useVehicleLoop(ID, sim, spawn, groundAt)
  const initial = spawnPosition()

  return (
    <RigidBody ref={bodyRef} colliders={false} position={[initial.x, initial.y, initial.z]} canSleep={false} ccd>
      {BODY_COLLIDERS.map((c, i) => (
        <CuboidCollider key={i} args={c.args} position={c.position} density={0} friction={0.6} />
      ))}
      <group ref={chassisRef}>
        <BodyShell spec={SPEC} />
        <Headlights spec={SPEC} on={lights} />
        <IndependentRig spec={SPEC} sim={sim} />
        <Driveline spec={SPEC} sim={sim} chassisRef={chassisRef} />
      </group>
    </RigidBody>
  )
}
