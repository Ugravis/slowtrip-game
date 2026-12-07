import { CuboidCollider, RigidBody, useAfterPhysicsStep, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Vec3 } from '@/game/core/math'
import { DECK_COLLIDER_GROUPS, TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { stepRampBox, Trailer, trailerModelOf, TRAILERS, type TrailerUnitId } from '@/game/trailer'
import { createGroundProbe } from '@/game/trailer/groundProbe'
import { Parking, trailerSlot, type VehicleUnitId, type VehicleSim } from '@/game/vehicle'
import { BodyShell, bodyColliderArgs } from '@/scene/vehicle/BodyShell'
import { CargoBayView } from '@/scene/vehicle/CargoBayView'
import { TrailerTailLights } from '@/scene/vehicle/Headlights'
import { IndependentRig } from '@/scene/vehicle/IndependentRig'
import { useCargoStore } from '@/state/cargoStore'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { carrierOf, towBrakes, trailerCargo, trailers, unstrapVehicle, type LiveTrailer } from '@/state/trailerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { inputManager } from '@/game/input'
import { stepVehicleWinch } from '@/game/winch'
import { isDriving } from '@/state/playerStore'
import { isDriven, trailerWinches, vehicleChassis, winchGround } from '@/state/winchStore'
import { WinchView } from '@/scene/vehicle/WinchView'
import { trailerViews } from './trailerViews'
import { RampsView } from './RampsView'
import { StrapsView } from './StrapsView'
import { CARAVAN_LEAF, TrailerParts } from './TrailerParts'
import { InteriorView } from '@/scene/vehicle/InteriorView'
import { trailerSpecs } from '@/state/liveSpecs'

/** Drop above its resting height when (re)spawning, so the wheels settle onto the springs. */
const DROP_HEIGHT = 0.3

interface Props {
  id: TrailerUnitId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
}

/**
 * A trailer parked in its slot behind the fleet, coupled by a vehicle backing its hitch up to it (see
 * `trailerStore`). Once coupled it follows its tractor's brakes; uncoupled, or towed by a vehicle
 * parked, it settles and sleeps like a parked vehicle.
 */
export const TrailerBody = ({ id, spawn, groundAt }: Props) => {
  const spec = trailerSpecs[id]
  const { tuning } = TRAILERS[trailerModelOf(id)]
  const bodyRef = useRef<RapierRigidBody>(null)
  const standRefs = useRef<(RapierCollider | null)[]>([])
  const rampRefs = useRef<(RapierCollider | null)[]>([])
  const lanes = spec.carrier?.ramps.lanes ?? []
  const trailer = useRef<LiveTrailer | null>(null)
  const sim = useRef<VehicleSim | null>(null)
  const parking = useRef<Parking | null>(null)
  const payload = useRef(-1)
  const { world, rapier } = useRapier()
  const ground = useMemo(() => createGroundProbe(world, rapier), [world, rapier])
  const respawnToken = useDebugStore((s) => s.respawnToken)
  // Bumped on every coupling: the stands crank up or down.
  useCargoStore((s) => s.revision)
  // A garage layout swaps `spec.interior`: redraw with it.
  useFitStore((s) => s.trailers[id].layout)
  // Its tail lamps light with its tractor's lights (read on render: a coupling re-renders it).
  const lights = useVehicleStore((s) => {
    const id = trailer.current?.tractor?.id
    return id ? s.vehicles[id].lights : false
  })

  const spawnPosition = useCallback((): Vec3 => {
    const { chassis } = trailerSlot(trailerModelOf(id))
    const x = spawn.x + chassis.x
    const z = spawn.z + chassis.z
    const rest = tuning.restLength - spec.mountHeight + spec.wheelRadius
    return { x, y: groundAt(x, z) + rest + DROP_HEIGHT, z }
  }, [id, spawn.x, spawn.z, groundAt, spec, tuning])

  useEffect(() => {
    const body = bodyRef.current
    const stands = standRefs.current.filter((c): c is RapierCollider => c !== null)
    const ramps = rampRefs.current.filter((c): c is RapierCollider => c !== null)
    if (!body || stands.length !== spec.stands.length || ramps.length !== lanes.length) return
    const t: LiveTrailer = new Trailer(world, rapier, body, spec, tuning, stands, ramps)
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
  }, [world, rapier, id, spec, tuning, lanes.length])

  useEffect(() => {
    const t = trailer.current
    if (!t) return
    // Back in its slot empty, ramps up, its winch unhooked: whatever it carried respawns in its own slot.
    for (const w of trailerWinches[id]) w.detach()
    unstrapVehicle(id)
    t.unstrap()
    t.ramps?.stow()
    t.resetPose(spawnPosition(), 0)
    useCargoStore.setState((s) => ({ revision: s.revision + 1 }))
  }, [spawnPosition, respawnToken])

  useBeforePhysicsStep((w) => {
    const t = trailer.current
    if (!t || !parking.current) return
    // Strapped on a carrier: frozen, carried along by it (see `Trailer.carry`). Nothing to step.
    if (carrierOf(id)) return
    const hold = trailerCargo[id]
    if (payload.current !== hold.version) {
      t.setPayload(hold.mass, hold.center)
      payload.current = hold.version
      t.chassis.wakeUp()
    }
    const tractor = t.tractor
    const brakes = tractor ? towBrakes[tractor.id] : null
    // Its winch, worked from the towing vehicle's seat (Y / H): it pulls a vehicle up the deck by its tow point.
    const winches = trailerWinches[id]
    let hooked = false
    for (const winch of winches) {
      const drive = tractor && tractor.id === useVehicleStore.getState().active && isDriving() && isDriven(winch) ? inputManager.readAxes().winch : 0
      const carrier = winch.anchor?.carrier?.vehicle as VehicleUnitId | undefined
      const towed = carrier ? vehicleChassis[carrier] : null
      if (carrier && !towed) winch.detach()
      stepVehicleWinch(winch, t.chassis, drive, w.timestep, winchGround.at, towed)
      hooked ||= winch.attached
    }
    // Uncoupled, it parks on its stands; coupled, when its tractor does. Never with its ramps moving or a cable hooked.
    const canPark = (!brakes || (tractor!.id !== useVehicleStore.getState().active && brakes.handbrake)) && !t.ramps?.moving && !hooked
    if (!parking.current.update(canPark, w.timestep)) return
    t.step(brakes?.brake ?? 0, brakes?.handbrake ?? true, w.timestep, brakes?.rolling ?? false, ground)
  })

  useAfterPhysicsStep(() => {
    const t = trailer.current
    if (!t || t.chassis.isSleeping() || carrierOf(id)) return
    t.sim.afterStep()
    t.carry()
  })

  // Re-read on every load change (the cargo revision re-renders it): a new list when what is strapped changes.
  const loadVersion = trailer.current?.loadVersion ?? 0
  const straps = useMemo(() => trailer.current?.strapped.flatMap((v) => v.straps) ?? [], [loadVersion])
  const initial = spawnPosition()
  const tractor = trailer.current?.tractor?.id ?? null
  const coupled = tractor !== null
  return (
    <RigidBody ref={bodyRef} colliders={false} position={[initial.x, initial.y, initial.z]} ccd>
      {bodyColliderArgs(spec).map((c, i) => (
        <CuboidCollider
          key={i}
          args={c.args}
          position={c.position}
          density={0}
          friction={0.6}
          collisionGroups={spec.carrier?.deck.includes(i) ? DECK_COLLIDER_GROUPS : TRAILER_COLLIDER_GROUPS}
        />
      ))}
      {/* A carrier's fixed step ramps, up to its gooseneck: drivable, solid. */}
      {spec.carrier?.steps &&
        spec.carrier.steps.lanes.map((x, i) => {
          const s = spec.carrier!.steps!
          const b = stepRampBox(s)
          return (
            <CuboidCollider
              key={`step-${i}`}
              args={[s.width / 2, s.thickness / 2, b.halfLength]}
              position={[x, b.y, b.z]}
              rotation={[b.tilt, 0, 0]}
              density={0}
              friction={1}
              collisionGroups={DECK_COLLIDER_GROUPS}
            />
          )
        })}
      {/* A carrier's ramps: drivable, pushing nothing (no solver contacts); placed and switched on by `Ramps`. */}
      {spec.carrier &&
        lanes.map((x, i) => {
          const r = spec.carrier!.ramps
          return (
            <CuboidCollider
              key={`ramp-${i}`}
              ref={(c) => {
                rampRefs.current[i] = c
              }}
              args={[r.width / 2, r.thickness / 2, r.length / 2]}
              position={[x, r.hinge.y, r.hinge.z]}
              density={0}
              friction={1}
              solverGroups={0}
              collisionGroups={0}
            />
          )
        })}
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
      <group
        ref={(g) => {
          trailerViews[id] = g
        }}
      >
        <BodyShell spec={spec} />
        <TrailerParts spec={spec} tuning={tuning} coupled={coupled} drawbarOffset={trailer.current?.drawbarOffset ?? 0} />
        <TrailerTailLights id={id} spec={spec} on={lights && coupled} />
        <CargoBayView hold={trailerCargo[id]} />
        {spec.interior && <InteriorView id={id} spec={spec.interior} body={bodyRef} leafLook={CARAVAN_LEAF} />}
        <IndependentRig spec={spec} sim={sim} />
        {spec.carrier && <RampsView spec={spec.carrier} body={spec.body} trailer={trailer} />}
        {spec.carrier && <StrapsView straps={straps} />}
        {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
      </group>
    </RigidBody>
  )
}
