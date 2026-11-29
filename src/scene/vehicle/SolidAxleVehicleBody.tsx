import {
  BallCollider,
  CuboidCollider,
  RigidBody,
  interactionGroups,
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier'
import { useEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { SolidAxleVehicle, VEHICLES, axleRestOffset, type SolidAxleSpec, type VehicleSim } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { BodyShell, bodyColliderArgs } from './BodyShell'
import { Headlights } from './Headlights'
import { ChassisFrame } from './ChassisFrame'
import { SolidAxleAssembly, SolidAxleSprings, springAnchors } from './SolidAxleRig'
import { useVehicleLoop } from './useVehicleLoop'

const ID = 'solidAxle'
const SPEC = VEHICLES[ID].spec as SolidAxleSpec
const BODY_COLLIDERS = bodyColliderArgs(SPEC)
const SPRING_TOPS = springAnchors(SPEC).map((a) => a.top)
/** The chassis and its own axles overlap: they must not collide with each other. */
const CHASSIS_GROUPS = interactionGroups([1])
const AXLE_GROUPS = interactionGroups([2], [0, 2])
const AXLES = [0, 1] as const

interface Props {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  chassisRef: RefObject<Group | null>
}

/** Solid-axle 4x4: chassis and two axle bodies, jointed and sprung in SolidAxleVehicle. */
export const SolidAxleVehicleBody = ({ spawn, groundAt, chassisRef }: Props) => {
  const chassisBody = useRef<RapierRigidBody>(null)
  const axleBodies = [useRef<RapierRigidBody>(null), useRef<RapierRigidBody>(null)] as const
  const axleGroups = [useRef<Group>(null), useRef<Group>(null)] as [RefObject<Group | null>, RefObject<Group | null>]
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[ID].lights)

  useEffect(() => {
    const chassis = chassisBody.current
    const front = axleBodies[0].current
    const rear = axleBodies[1].current
    if (!chassis || !front || !rear) return
    const s = new SolidAxleVehicle(world, rapier, chassis, [front, rear], SPEC, useDebugStore.getState().vehicle[ID])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
    // Body refs are stable for the component's life.
  }, [world, rapier])

  const spawnPosition = useVehicleLoop(ID, sim, spawn, groundAt)
  const p = spawnPosition()
  const tuning = useDebugStore.getState().vehicle[ID]
  const h = SPEC.housingHalfExtents

  return (
    <>
      <RigidBody ref={chassisBody} colliders={false} position={[p.x, p.y, p.z]} canSleep={false} ccd>
        {BODY_COLLIDERS.map((c, i) => (
          <CuboidCollider key={i} args={c.args} position={c.position} density={0} friction={0.6} collisionGroups={CHASSIS_GROUPS} />
        ))}
        <group ref={chassisRef}>
          <BodyShell spec={SPEC} />
          <ChassisFrame spec={SPEC} anchors={SPRING_TOPS} />
          <Headlights spec={SPEC} on={lights} />
        </group>
      </RigidBody>
      {AXLES.map((axle) => {
        const off = axleRestOffset(SPEC, tuning, axle)
        return (
          <RigidBody
            key={axle}
            ref={axleBodies[axle]}
            colliders={false}
            position={[p.x + off.x, p.y + off.y, p.z + off.z]}
            canSleep={false}
          >
            {/* Housing and differential can hit rocks; the wheels are rays. */}
            <CuboidCollider args={[h.x, h.y, h.z]} density={0} collisionGroups={AXLE_GROUPS} />
            <BallCollider args={[SPEC.diffRadius]} density={0} collisionGroups={AXLE_GROUPS} />
            <group ref={axleGroups[axle]}>
              <SolidAxleAssembly spec={SPEC} axle={axle} sim={sim} />
            </group>
          </RigidBody>
        )
      })}
      <SolidAxleSprings spec={SPEC} chassisRef={chassisRef} axleRefs={axleGroups} />
    </>
  )
}
