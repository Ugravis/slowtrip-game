import {
  BallCollider,
  CuboidCollider,
  RigidBody,
  interactionGroups,
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier'
import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { axleRestOffset, FuelFlap, modelOf, SolidAxleVehicle, type SolidAxleSpec, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { AXLE_GROUP } from '@/game/physics/groups'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { useVehicleStore, vehicleDamage, vehicleFuel, vehicleIgnition } from '@/state/vehicleStore'
import { BodyCollider, BodyShell, bodyColliderArgs } from './BodyShell'
import { BodyModel } from './BodyModel'
import { BODY_MODELS } from './bodyModels'
import { bodyDoors } from '@/state/bodyDoorStore'
import { Driveline } from './Driveline'
import { CockpitView } from './CockpitView'
import { CargoBayView } from './CargoBayView'
import { InteriorView } from './InteriorView'
import { vehicleCargo } from '@/state/cargoStore'
import { FuelTankView } from './FuelTankView'
import { VehicleHeadlights, useVehicleLenses } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { WinchView } from './WinchView'
import { ChassisFrame } from './ChassisFrame'
import { SolidAxleAssembly, SolidAxleSprings, springAnchors } from './SolidAxleRig'
import { useVehicleLoop } from './useVehicleLoop'
import { useDoorColliders } from './doorColliders'
import { vehicleSpecs } from '@/state/liveSpecs'

/** The chassis and its own axles overlap: they must not collide with each other. */
const CHASSIS_GROUPS = interactionGroups([1])
const AXLE_GROUPS = interactionGroups([AXLE_GROUP], [0, AXLE_GROUP])

interface Props {
  id: VehicleUnitId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  chassisRef: RefObject<Group | null>
}

/** Solid-axle vehicle: chassis and one body per axle, jointed and sprung in SolidAxleVehicle. */
export const SolidAxleVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = vehicleSpecs[id] as SolidAxleSpec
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
  // A drawn model lights its own lamp parts with these, and opens its fuel flap while the tank fills.
  const lenses = useVehicleLenses(id, lights)
  const fuelFlap = useMemo(() => (spec.fuelFlap ? { flap: new FuelFlap(spec.fuelFlap), refueled: () => vehicleFuel[id].refueled } : undefined), [spec, id])
  // A garage layout swaps `spec.interior`: redraw with it.
  useFitStore((s) => s.vehicles[id].layout)

  useEffect(() => {
    const chassis = chassisBody.current
    const axles = spec.axles.map((_, i) => axleBodies.current[i] ?? null)
    if (!chassis || axles.some((a) => !a)) return
    const s = new SolidAxleVehicle(world, rapier, chassis, axles as RapierRigidBody[], spec, useDebugStore.getState().vehicle[modelOf(id)])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
    // Body refs are stable for the component's life.
  }, [world, rapier, spec, id])

  const spawnPosition = useVehicleLoop(id, sim, spawn, groundAt)
  const p = spawnPosition()
  const tuning = useDebugStore.getState().vehicle[modelOf(id)]
  const h = spec.housingHalfExtents
  const model = BODY_MODELS[modelOf(id)]
  // A drawn vehicle: the shared parts kit instead of the reading aids.
  const kit = spec.parts !== undefined
  const doorCollider = useDoorColliders(spec, model ? bodyDoors[id] : undefined)

  return (
    <>
      <RigidBody ref={chassisBody} colliders={false} position={[p.x, p.y, p.z]} ccd>
        {bodyColliders.map((c, i) => (
          <BodyCollider key={i} ref={doorCollider(i)} volume={c} density={0} friction={0.6} collisionGroups={CHASSIS_GROUPS} />
        ))}
        <group ref={chassisRef}>
          {model ? (
            <Suspense fallback={<BodyShell spec={spec} />}>
              <BodyModel url={model} doors={bodyDoors[id]} lenses={lenses} fuelFlap={fuelFlap} />
            </Suspense>
          ) : (
            <BodyShell spec={spec} />
          )}
          <ChassisFrame spec={spec} anchors={springTops} kit={kit} />
          {/* A drawn model's lenses are its own lamp parts. */}
          {!model && <VehicleHeadlights id={id} spec={spec} on={lights} />}
          <FuelTankView id={id} spec={spec} kit={kit} />
          <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
          {spec.interior && <InteriorView id={id} spec={spec.interior} body={chassisBody} />}
          {spec.winches?.map((w) => <WinchView key={w.label} spec={w} kit={kit} />)}
          <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} kit={kit} />
          <VehicleHitch id={id} kit={kit} />
          <Driveline spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={axleGroups} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} covered={model !== undefined} engine={spec.parts?.engine} />
          <CockpitView id={id} cockpit={vehicleSpecs[id].cockpit} sim={sim} parts={spec.parts} />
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
              <SolidAxleAssembly spec={spec} axle={axle} sim={sim} model={model} kit={kit} />
            </group>
          </RigidBody>
        )
      })}
      <SolidAxleSprings spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={axleGroups} kit={kit} />
    </>
  )
}
