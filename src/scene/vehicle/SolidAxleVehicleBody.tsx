import {
  BallCollider,
  CuboidCollider,
  RigidBody,
  interactionGroups,
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { SolidAxleVehicle, VEHICLES, axleRestOffset, type SolidAxleSpec, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { AXLE_GROUP } from '@/game/physics/groups'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { useVehicleStore, vehicleDamage, vehicleIgnition } from '@/state/vehicleStore'
import { BodyShell, bodyColliderArgs } from './BodyShell'
import { Driveline } from './Driveline'
import { CockpitView } from './CockpitView'
import { CargoBayView } from './CargoBayView'
import { InteriorView } from './InteriorView'
import { vehicleCargo } from '@/state/cargoStore'
import { FuelTankView } from './FuelTankView'
import { VehicleHeadlights } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { WinchView } from './WinchView'
import { ChassisFrame } from './ChassisFrame'
import { SolidAxleAssembly, SolidAxleSprings, springAnchors } from './SolidAxleRig'
import { useVehicleLoop } from './useVehicleLoop'

/** The chassis and its own axles overlap: they must not collide with each other. */
const CHASSIS_GROUPS = interactionGroups([1])
const AXLE_GROUPS = interactionGroups([AXLE_GROUP], [0, AXLE_GROUP])

interface Props {
  id: VehicleId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  chassisRef: RefObject<Group | null>
}

/** Solid-axle vehicle: chassis and one body per axle, jointed and sprung in SolidAxleVehicle. */
export const SolidAxleVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = VEHICLES[id].spec as SolidAxleSpec
  const { bodyColliders, springTops } = useMemo(
    () => ({ bodyColliders: bodyColliderArgs(spec), springTops: springAnchors(spec).map((a) => a.top) }),
    [spec],
  )
  const chassisBody = useRef<RapierRigidBody>(null)
  const axleBodies = useRef<(RapierRigidBody | null)[]>([])
  // One ref object per axle, stable for the component's life (the spec never changes).
  const axleGroups = useMemo(() => spec.axles.map(() => ({ current: null }) as RefObject<Group | null>), [spec])
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[id].lights)
  // A garage layout swaps `spec.interior`: redraw with it.
  useFitStore((s) => s.vehicles[id].layout)

  useEffect(() => {
    const chassis = chassisBody.current
    const axles = spec.axles.map((_, i) => axleBodies.current[i] ?? null)
    if (!chassis || axles.some((a) => !a)) return
    const s = new SolidAxleVehicle(world, rapier, chassis, axles as RapierRigidBody[], spec, useDebugStore.getState().vehicle[id])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
    // Body refs are stable for the component's life.
  }, [world, rapier, spec, id])

  const spawnPosition = useVehicleLoop(id, sim, spawn, groundAt)
  const p = spawnPosition()
  const tuning = useDebugStore.getState().vehicle[id]
  const h = spec.housingHalfExtents

  return (
    <>
      <RigidBody ref={chassisBody} colliders={false} position={[p.x, p.y, p.z]} ccd>
        {bodyColliders.map((c, i) => (
          <CuboidCollider key={i} args={c.args} position={c.position} density={0} friction={0.6} collisionGroups={CHASSIS_GROUPS} />
        ))}
        <group ref={chassisRef}>
          <BodyShell spec={spec} />
          <ChassisFrame spec={spec} anchors={springTops} />
          <VehicleHeadlights id={id} spec={spec} on={lights} />
          <FuelTankView id={id} spec={spec} />
          <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
          {spec.interior && <InteriorView id={id} spec={spec.interior} body={chassisBody} />}
          {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
          <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} />
        <VehicleHitch id={id} />
          <Driveline spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={axleGroups} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
          <CockpitView id={id} cockpit={VEHICLES[id].spec.cockpit} sim={sim} />
        </group>
      </RigidBody>
      {spec.axles.map((_, axle) => {
        const off = axleRestOffset(spec, tuning, axle)
        return (
          <RigidBody
            key={axle}
            ref={(b) => void (axleBodies.current[axle] = b)}
            colliders={false}
            position={[p.x + off.x, p.y + off.y, p.z + off.z]}
          >
            {/* Housing and differential can hit rocks; the wheels are swept probes. */}
            <CuboidCollider args={[h.x, h.y, h.z]} density={0} collisionGroups={AXLE_GROUPS} />
            <BallCollider args={[spec.diffRadius]} density={0} collisionGroups={AXLE_GROUPS} />
            <group ref={axleGroups[axle]}>
              <SolidAxleAssembly spec={spec} axle={axle} sim={sim} />
            </group>
          </RigidBody>
        )
      })}
      <SolidAxleSprings spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={axleGroups} />
    </>
  )
}
