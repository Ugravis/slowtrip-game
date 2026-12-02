import { CuboidCollider, RigidBody, useAfterPhysicsStep, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { useCallback, useEffect, useRef } from 'react'
import type { Vec3 } from '@/game/core/math'
import { TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { TRAILERS, Trailer, type TrailerId } from '@/game/trailer'
import { Parking, trailerSlot, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { BodyShell, bodyColliderArgs } from '@/scene/vehicle/BodyShell'
import { CargoBayView } from '@/scene/vehicle/CargoBayView'
import { Headlights } from '@/scene/vehicle/Headlights'
import { IndependentRig } from '@/scene/vehicle/IndependentRig'
import { useCargoStore } from '@/state/cargoStore'
import { useDebugStore } from '@/state/debugStore'
import { towBrakes, trailerCargo, trailers } from '@/state/trailerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { TrailerParts } from './TrailerParts'

/** Drop above its resting height when (re)spawning, so the wheels settle onto the springs. */
const DROP_HEIGHT = 0.3
/**
 * Springs rated for the full load (a trailer carries more than its own weight): a load keeps the
 * ride height (see `levelSprings`).
 */
const TRAILER_LEVELING = 1

interface Props {
  id: TrailerId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
}

/**
 * A trailer parked in its slot behind the fleet, coupled by a vehicle backing its hitch up to it (see
 * `trailerStore`). Once coupled it follows its tractor's brakes; uncoupled, or towed by a vehicle
 * parked, it settles and sleeps like a parked vehicle.
 */
export const TrailerBody = ({ id, spawn, groundAt }: Props) => {
  const { spec, tuning } = TRAILERS[id]
  const bodyRef = useRef<RapierRigidBody>(null)
  const standRefs = useRef<(RapierCollider | null)[]>([])
  const trailer = useRef<Trailer<VehicleId> | null>(null)
  const sim = useRef<VehicleSim | null>(null)
  const parking = useRef<Parking | null>(null)
  const payload = useRef(-1)
  const { world, rapier } = useRapier()
  const respawnToken = useDebugStore((s) => s.respawnToken)
  // Bumped on every coupling: the stands crank up or down.
  useCargoStore((s) => s.revision)
  // Its tail lamps light with its tractor's lights (read on render: a coupling re-renders it).
  const lights = useVehicleStore((s) => {
    const id = trailer.current?.tractor?.id
    return id ? s.vehicles[id].lights : false
  })

  const spawnPosition = useCallback((): Vec3 => {
    const { chassis } = trailerSlot(id)
    const x = spawn.x + chassis.x
    const z = spawn.z + chassis.z
    const rest = tuning.restLength - spec.mountHeight + spec.wheelRadius
    return { x, y: groundAt(x, z) + rest + DROP_HEIGHT, z }
  }, [id, spawn.x, spawn.z, groundAt, spec, tuning])

  useEffect(() => {
    const body = bodyRef.current
    const stands = standRefs.current.filter((c): c is RapierCollider => c !== null)
    if (!body || stands.length !== spec.stands.length) return
    const t = new Trailer<VehicleId>(world, rapier, body, spec, tuning, stands)
    trailer.current = t
    sim.current = t.sim
    parking.current = new Parking([body])
    payload.current = -1
    trailers[id] = t
    return () => {
      trailers[id] = null
      trailer.current = null
      sim.current = null
      t.dispose()
    }
  }, [world, rapier, id, spec, tuning])

  useEffect(() => {
    trailer.current?.resetPose(spawnPosition(), 0)
  }, [spawnPosition, respawnToken])

  useBeforePhysicsStep((w) => {
    const t = trailer.current
    if (!t || !parking.current) return
    const hold = trailerCargo[id]
    if (payload.current !== hold.version) {
      t.sim.setPayload(hold.mass, hold.center, TRAILER_LEVELING)
      payload.current = hold.version
      t.chassis.wakeUp()
    }
    const tractor = t.tractor
    const brakes = tractor ? towBrakes[tractor.id] : null
    // Uncoupled, it parks on its stands; coupled, when its tractor does.
    const canPark = !brakes || (tractor!.id !== useVehicleStore.getState().active && brakes.handbrake)
    if (!parking.current.update(canPark, w.timestep)) return
    t.step(brakes?.brake ?? 0, brakes?.handbrake ?? true, w.timestep, brakes?.rolling ?? false)
  })

  useAfterPhysicsStep(() => {
    const t = trailer.current
    if (!t || t.chassis.isSleeping()) return
    t.sim.afterStep()
  })

  const initial = spawnPosition()
  const tractor = trailer.current?.tractor?.id ?? null
  const coupled = tractor !== null
  return (
    <RigidBody ref={bodyRef} colliders={false} position={[initial.x, initial.y, initial.z]} ccd>
      {bodyColliderArgs(spec).map((c, i) => (
        <CuboidCollider key={i} args={c.args} position={c.position} density={0} friction={0.6} collisionGroups={TRAILER_COLLIDER_GROUPS} />
      ))}
      {spec.stands.map(({ halfExtents: h, center: c }, i) => (
        <CuboidCollider
          key={`stand-${i}`}
          ref={(r) => {
            standRefs.current[i] = r
          }}
          args={[h.x, h.y, h.z]}
          position={[c.x, c.y, c.z]}
          density={0}
          friction={1}
          collisionGroups={TRAILER_COLLIDER_GROUPS}
        />
      ))}
      <group>
        <BodyShell spec={spec} />
        <TrailerParts spec={spec} tuning={tuning} coupled={coupled} drawbarOffset={trailer.current?.drawbarOffset ?? 0} />
        <Headlights spec={spec} on={lights && coupled} tailOnly />
        <CargoBayView hold={trailerCargo[id]} />
        <IndependentRig spec={spec} sim={sim} />
      </group>
    </RigidBody>
  )
}
