import { RigidBody, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { ArticulatedVehicle, modelOf, onFrontFrame, type Ignition, type VehicleDamage, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore, vehicleBeacon, vehicleDamage, vehicleIgnition } from '@/state/vehicleStore'
import { vehicleCargo } from '@/state/cargoStore'
import { useVehicleLoop } from './useVehicleLoop'
import { BodyCollider, ShellBoxes, bodyColliderArgs } from './BodyShell'
import { CargoBayView } from './CargoBayView'
import { FuelTankView } from './FuelTankView'
import { Beacons } from './Beacons'
import { VehicleHeadlights } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { CockpitView } from './CockpitView'
import { ArticulatedRig, HingeGroup, type ArticulatedSpec } from './ArticulatedRig'
import { vehicleSpecs } from '@/state/liveSpecs'

interface Props {
  id: VehicleUnitId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  /** Visual root following the interpolated chassis transform; read by the chase camera. */
  chassisRef: RefObject<Group | null>
}

/**
 * Both frames' body volumes and tow points, the front ones swinging about the hinge, and the running gear: what the
 * world and the showroom draw alike.
 */
export const ArticulatedFrames = ({ spec, sim, ignition, damage }: { spec: ArticulatedSpec; sim: RefObject<VehicleSim | null>; ignition: Ignition; damage: VehicleDamage }) => {
  const frames = useMemo(() => {
    const front = (z: number) => onFrontFrame(spec.articulation, z)
    return {
      rear: spec.body.filter((v) => !front(v.center.z)),
      front: spec.body.filter((v) => front(v.center.z)),
      towRear: spec.towPoints.filter((t) => !front(t.mount.z)),
      towFront: spec.towPoints.filter((t) => front(t.mount.z)),
    }
  }, [spec])
  const road = spec.roadLayout !== undefined
  return (
    <>
      <ShellBoxes volumes={frames.rear} />
      <HingeGroup sim={sim} pivotZ={spec.articulation.pivotZ}>
        <ShellBoxes volumes={frames.front} />
        <TowPointView points={frames.towFront} road={road} />
      </HingeGroup>
      <TowPointView points={frames.towRear} road={road} />
      <ArticulatedRig spec={spec} sim={sim} ignition={ignition} damage={damage} />
    </>
  )
}

/**
 * Articulated vehicle (a wheel loader): one chassis body, the rear frame, its front frame's colliders, body and
 * axle swinging about the hinge as it folds (see `ArticulatedVehicle`).
 */
export const ArticulatedVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = vehicleSpecs[id] as ArticulatedSpec
  const bodyColliders = useMemo(() => bodyColliderArgs(spec), [spec])
  const bodyRef = useRef<RapierRigidBody>(null)
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[id].lights)
  const colliderRefs = useRef<(RapierCollider | null)[]>([])
  const placedAngle = useRef(0)

  // The front frame's colliders follow its swing, before the step that reads them.
  useBeforePhysicsStep(() => {
    const s = sim.current
    if (!(s instanceof ArticulatedVehicle) || s.angle === placedAngle.current) return
    const angle = (placedAngle.current = s.angle)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const rotation = { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }
    const pivot = spec.articulation.pivotZ
    spec.body.forEach((v, i) => {
      const c = colliderRefs.current[i]
      if (!c || !onFrontFrame(spec.articulation, v.center.z)) return
      const { x, y } = v.center
      const z = v.center.z - pivot
      c.setTranslationWrtParent({ x: x * cos + z * sin, y, z: pivot - x * sin + z * cos })
      c.setRotationWrtParent(rotation)
    })
  })

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const s = new ArticulatedVehicle(world, rapier, body, spec, useDebugStore.getState().vehicle[modelOf(id)])
    sim.current = s
    placedAngle.current = 0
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
        <BodyCollider
          key={i}
          ref={(r) => {
            colliderRefs.current[i] = r
          }}
          volume={c}
          density={0}
          friction={0.6}
        />
      ))}
      <group ref={chassisRef}>
        <ArticulatedFrames spec={spec} sim={sim} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
        <VehicleHeadlights id={id} spec={spec} on={lights} />
        {spec.beacons && vehicleBeacon[id] && <Beacons points={spec.beacons} beacon={vehicleBeacon[id]} kit={spec.parts?.beacon} />}
        <FuelTankView id={id} spec={spec} />
        <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
        <VehicleHitch id={id} />
        <CockpitView id={id} cockpit={vehicleSpecs[id].cockpit} sim={sim} />
      </group>
    </RigidBody>
  )
}
