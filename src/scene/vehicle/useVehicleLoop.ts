import { useThree } from '@react-three/fiber'
import { useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { Vector3 } from 'three'
import { rotateByQuat, type Quat, type Vec3 } from '@/game/core/math'
import { NEUTRAL_AXES, inputManager } from '@/game/input'
import type { Interactor } from '@/game/interact'
import { burnFuel, headingOf, headingToward, isArticulated, modelOf, NO_HITCH_LOAD, onFrontFrame, onHouse, Parking, pivotZOf, slewControlOf, spawnSlot, swingPoint, writeTelemetry, type HitchLoad, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { barSteer, toChassis } from '@/game/towbar'
import { createTowDriver, driveTowed, placeTowAnchor, stepVehicleWinch, type TowPull } from '@/game/winch'
import { hitchFor, hitchPoint, canUncouple, isFifthWheel, trailerBrake, type HitchSpec } from '@/game/trailer'
import { useDebugStore } from '@/state/debugStore'
import { fittedHitches } from '@/state/fitStore'
import { publishCargo, vehicleCargo } from '@/state/cargoStore'
import { interactionSystem, publishOffer } from '@/state/interactStore'
import {
  carrierOf,
  publishStrapped,
  type LiveTrailer,
  publishTrailers,
  resetCoupled,
  towBrakes,
  trailerCargo,
  trailerOf,
  trailers,
  uncoupleFrom,
  unstrapVehicle,
  vehicleSims,
} from '@/state/trailerStore'
import { isDriving, usePlayerStore } from '@/state/playerStore'
import { vehicleOdometers } from '@/state/statsStore'
import { useVehicleStore, vehicleBeacon, vehicleDamage, vehicleFuel, vehicleIgnition, vehicleSlew, vehicleTelemetry, vehicleTipper } from '@/state/vehicleStore'
import {
  detachTowsOn,
  isDriven,
  tightestCable,
  publishWinch,
  towLinked,
  vehicleChassis,
  vehicleTowPoints,
  vehicleWinches,
} from '@/state/winchStore'
import { vehicleSpecs } from '@/state/liveSpecs'
import { barLinked, barTowing, detachBarsOn } from '@/state/towBarStore'

/** Drop height above the ground when (re)spawning, so the wheels settle onto the springs. */
const DROP_HEIGHT = 1.4
const THROTTLE_DEADZONE = 0.05

/**
 * What `trailer` rests on `hitch`, written into `out`: its coupler's static load, the whole mass
 * towed (goods and strapped vehicles included). A fifth wheel's air suspension takes back all the sag.
 */
const towLoad = (trailer: LiveTrailer, hitch: HitchSpec, out: HitchLoad): HitchLoad => {
  const { spec } = trailer
  out.load = trailer.staticLoad
  hitchPoint(hitch, spec.coupler.kind, out.point)
  out.towed = spec.mass + trailer.payloadMass
  out.leveling = isFifthWheel(hitch.kind) ? 1 : 0
  return out
}

/** The driven vehicle as an interactor, refreshed each step without allocating. */
const createInteractor = (id: VehicleUnitId, sim: VehicleSim): Interactor & { pose: { q: Quat; p: Vec3 } } => {
  const pose = { q: { x: 0, y: 0, z: 0, w: 1 }, p: { x: 0, y: 0, z: 0 } }
  return {
    vehicle: id,
    spec: sim.spec,
    speed: 0,
    fuel: vehicleFuel[id],
    damage: vehicleDamage[id],
    pose,
    toWorld: (local, out) => {
      rotateByQuat(pose.q, local, out)
      out.x += pose.p.x
      out.y += pose.p.y
      out.z += pose.p.z
      return out
    },
  }
}

/**
 * Shared per-vehicle plumbing: live tuning, respawn / upright requests, and the
 * fixed-step drive loop. Only the active vehicle gets the driver's input and
 * writes the telemetry; the others idle on their parking brake and, once settled,
 * sleep without being stepped (see `Parking`).
 * Call it after the effect that creates the simulation.
 */
export const useVehicleLoop = (
  id: VehicleUnitId,
  sim: RefObject<VehicleSim | null>,
  spawn: Vec3,
  groundAt: (x: number, z: number) => number,
): (() => Vec3) => {
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const camera = useThree((s) => s.camera)
  /** A turret's aim: the camera's direction, world then chassis space (by the chassis' inverse rotation); the heading it last gave. */
  const look = useRef({ dir: new Vector3(), inverse: { x: 0, y: 0, z: 0, w: 1 }, local: { x: 0, y: 0, z: 0 }, target: 0 })
  // Gravity's direction in chassis space, for a dump bed's swinging gate.
  const down = useRef({ inverse: { x: 0, y: 0, z: 0, w: 1 }, local: { x: 0, y: 0, z: 0 } })
  const uprightToken = useVehicleStore((s) => s.uprightToken)
  const handledUpright = useRef(uprightToken)
  const teleport = useVehicleStore((s) => s.teleport)
  const handledTeleport = useRef(teleport.token)
  const { chassis } = spawnSlot(modelOf(id))
  const parking = useRef<{ sim: VehicleSim; parking: Parking } | null>(null)
  const interactor = useRef<ReturnType<typeof createInteractor> | null>(null)
  /** Load last given to the simulation: re-applied when the hold or the leveling changes, or the simulation is rebuilt. */
  const payload = useRef<{ sim: VehicleSim | null; version: number; leveling: number; trailer: string }>({ sim: null, version: -1, leveling: -1, trailer: '' })
  const hitchLoad = useRef<HitchLoad>({ load: 0, point: { x: 0, y: 0, z: 0 }, towed: 0, leveling: 0 })
  const towDriver = useRef(createTowDriver())
  const pull = useRef<TowPull>({ slack: 0, direction: { x: 0, y: 0, z: 0 }, mount: { x: 0, y: 0, z: 0 } })
  /** On a bar: the front axle's motion in chassis space (scratch), and the steering it last gave. */
  const barAxle = useRef<Vec3>({ x: 0, y: 0, z: 0 })
  const barSteerLast = useRef(0)

  const spawnPosition = useCallback((): Vec3 => {
    const x = spawn.x + chassis.x
    const z = spawn.z + chassis.z
    return { x, y: groundAt(x, z) + DROP_HEIGHT, z }
  }, [spawn.x, spawn.z, chassis.x, chassis.z, groundAt])

  // Every teleport unhooks the winches, and the cables hooked to the vehicle: they would span the map.
  useEffect(() => {
    for (const w of vehicleWinches[id]) w.detach()
    detachTowsOn(id)
    detachBarsOn(id)
    uncoupleFrom(id)
    unstrapVehicle(id)
    sim.current?.resetPose(spawnPosition(), 0)
    // The drop onto the wheels is no crash.
    vehicleDamage[id].settle()
  }, [id, sim, spawnPosition, respawnToken])

  useEffect(() => {
    const s = sim.current
    if (!s || uprightToken === handledUpright.current) return
    handledUpright.current = uprightToken
    if (useVehicleStore.getState().active !== id) return
    for (const w of vehicleWinches[id]) w.detach()
    detachTowsOn(id)
    detachBarsOn(id)
    unstrapVehicle(id)
    const p = s.chassis.translation()
    s.resetPose({ x: p.x, y: groundAt(p.x, p.z) + DROP_HEIGHT, z: p.z }, headingOf(s.chassis.rotation()))
    // Its trailer comes back upright too, still coupled.
    resetCoupled(id)
    // The drop onto the wheels is no crash.
    vehicleDamage[id].settle()
  }, [id, sim, uprightToken, groundAt])

  useEffect(() => {
    const s = sim.current
    if (!s || teleport.token === handledTeleport.current) return
    handledTeleport.current = teleport.token
    if (useVehicleStore.getState().active !== id) return
    for (const w of vehicleWinches[id]) w.detach()
    detachTowsOn(id)
    detachBarsOn(id)
    uncoupleFrom(id)
    unstrapVehicle(id)
    s.resetPose({ x: teleport.x, y: groundAt(teleport.x, teleport.z) + DROP_HEIGHT, z: teleport.z }, teleport.yaw)
    // The drop onto the wheels is no crash.
    vehicleDamage[id].settle()
  }, [id, sim, teleport, groundAt])

  useEffect(
    () =>
      useDebugStore.subscribe((s, prev) => {
        if (s.vehicle[modelOf(id)] === prev.vehicle[modelOf(id)]) return
        sim.current?.applyTuning(s.vehicle[modelOf(id)])
        // New springs or grip: let a parked vehicle settle on them.
        for (const b of sim.current?.bodies ?? []) b.wakeUp()
      }),
    [id, sim],
  )

  // Gone from the scene: nothing left for a cable to pull.
  useEffect(
    () => () => {
      vehicleChassis[id] = null
      vehicleSims[id] = null
      detachTowsOn(id)
      detachBarsOn(id)
      uncoupleFrom(id)
      unstrapVehicle(id)
    },
    [id],
  )

  useBeforePhysicsStep((world) => {
    const s = sim.current
    if (!s) return
    const { active, vehicles } = useVehicleStore.getState()
    const isActive = active === id
    // Tow points follow the chassis, asleep or not: other winches pick and pull them.
    vehicleChassis[id] = s.chassis
    vehicleSims[id] = s
    // Those on a slewing house swing with it, those on an articulated front frame with it.
    const towSpecs = vehicleSpecs[id].towPoints
    const swing = vehicleSlew[id]
    const art = isArticulated(s) ? s : null
    vehicleTowPoints[id].forEach((t, i) => {
      const mount = towSpecs[i]!.mount
      if (swing && t.carrier && onHouse(swing.ring, mount.y)) swingPoint(swing.angle, mount, t.carrier.mount, pivotZOf(swing.ring))
      else if (art && t.carrier && onFrontFrame(art.articulationSpec, mount.z)) swingPoint(art.angle, mount, t.carrier.mount, art.articulationSpec.pivotZ)
      placeTowAnchor(t, s.chassis)
    })
    // Strapped on a carrier: frozen, carried along by it (see `Trailer.carry`). Nothing to step.
    const carrier = carrierOf(id)
    if (carrier) {
      if (isActive) publishStrapped(carrier)
      return
    }
    if (parking.current?.sim !== s) parking.current = { sim: s, parking: new Parking(s.bodies) }
    // Loading changes the body's mass and balance only when the hold changes: nothing per step otherwise.
    const hold = vehicleCargo[id]
    const { leveling } = useDebugStore.getState()
    // So does a trailer: coupled, uncoupled, loaded.
    const coupled = trailerOf(id)
    const towed = coupled ? trailers[coupled] : null
    const trailerKey = towed ? `${coupled}:${towed.loadVersion}` : ''
    if (
      payload.current.sim !== s ||
      payload.current.version !== hold.version ||
      payload.current.leveling !== leveling ||
      payload.current.trailer !== trailerKey
    ) {
      s.setPayload(hold.mass, hold.center, leveling, towed ? towLoad(towed, hitchFor(fittedHitches[id], towed.spec.coupler.kind)!, hitchLoad.current) : NO_HITCH_LOAD)
      payload.current.sim = s
      payload.current.version = hold.version
      payload.current.leveling = leveling
      payload.current.trailer = trailerKey
    }
    // Tied to another vehicle by a cable or a bar, it never parks: either end may be pulled at any time.
    // Standing on a carrier's deck, it never sleeps either: no contact would wake it when the deck moves off.
    const canPark = !isActive && vehicles[id].handbrake && !towLinked(id) && !barLinked(id) && !s.onMovingGround
    // Its trailer's parking brake follows its own, asleep or not.
    towBrakes[id].handbrake = vehicles[id].handbrake
    // Beacons light as the engine starts and go dark as it stops (leaving stops it): parked ones too.
    vehicleBeacon[id]?.follow(vehicleIgnition[id].on)
    if (!parking.current.parking.update(canPark, world.timestep)) return
    // Driving keys only reach the active vehicle, and only while its driver sits in it with the camera on.
    const driving = isActive && isDriving()
    const axes = driving ? inputManager.readAxes() : NEUTRAL_AXES
    // Nobody at the wheel of a vehicle on a cable: a driver steers it along the cable and brakes gently when it slackens.
    let { forward: throttle, strafe: steer } = axes
    // Work mode: the tracks hold, Q / D swing the house instead, Z / S tip the dump bed (with the engine running, see
    // below). A turret following the camera leaves the tracks alone; A locks it instead.
    const slew = vehicleSlew[id]
    const turret = slew !== null && slewControlOf(slew.ring) === 'camera'
    const tipper = vehicleTipper[id]
    const swinging = slew !== null && !turret && vehicles[id].workMode
    const working = swinging || (tipper !== null && vehicles[id].workMode)
    if (working) {
      throttle = 0
      steer = 0
    }
    if (!isActive && tightestCable(id, pull.current)) {
      const d = driveTowed(towDriver.current, pull.current, s.chassis.rotation(), useDebugStore.getState().vehicle[modelOf(id)].maxSteer, s.forwardSpeed())
      throttle = d.throttle
      steer = d.steer
    }
    // On a bar, nobody at the wheel: the front wheels trail along the front axle's motion.
    if (!isActive && barTowing(id)) {
      const rot = s.chassis.rotation()
      const p = s.chassis.translation()
      const axle = barAxle.current
      rotateByQuat(rot, { x: 0, y: 0, z: vehicleSpecs[id].axles[0]?.z ?? 0 }, axle)
      const v = s.chassis.velocityAtPoint({ x: p.x + axle.x, y: p.y + axle.y, z: p.z + axle.z })
      toChassis({ x: p.x + v.x, y: p.y + v.y, z: p.z + v.z }, p, rot, axle)
      steer = barSteerLast.current = barSteer(axle, useDebugStore.getState().vehicle[modelOf(id)].maxSteer, barSteerLast.current)
    }
    const toggles = vehicles[id]
    const { handbrake } = toggles
    const fuel = vehicleFuel[id]
    // The driver turns the key from the seat (I held starts, pressed stops); a dry tank or a broken engine stalls it.
    const ignition = vehicleIgnition[id]
    const damage = vehicleDamage[id]
    const canRun = !fuel.empty && !damage.broken
    ignition.update(axes.ignition, canRun, world.timestep)
    if (ignition.on && !canRun) ignition.stop()
    // The engine turns while its driver sits in it (any camera): leaving stops it (see `park`).
    let running = ignition.on && isActive && usePlayerStore.getState().mode === 'driving'
    // A badly damaged engine stalls now and then: the key starts it again.
    if (damage.stalls(running, world.timestep, Math.random())) {
      ignition.stop()
      running = false
    }
    const { vehicle, fuelScale } = useDebugStore.getState()
    // Its trailer's static load, handed over before either simulation steps (see `Trailer.preload`).
    if (coupled) trailers[coupled]?.preload(world.timestep)
    // Overrun brakes: the trailer brakes with the pedal pressed against the motion.
    towBrakes[id].brake = trailerBrake(throttle, s.forwardSpeed())
    towBrakes[id].rolling = Math.abs(throttle) > THROTTLE_DEADZONE || !canUncouple(s.forwardSpeed())
    s.step(
      {
        // A failing engine gives less power: the same pedal asks less of it.
        throttle: throttle * damage.power,
        steer,
        handbrake,
        drivetrain: toggles,
        tirePressure: toggles.tirePressure,
        rearSteer: toggles.rearSteer,
        engineOn: running,
      },
      vehicle[modelOf(id)],
      world.timestep,
    )
    if (turret && driving && !vehicles[id].workMode) {
      // Toward where the camera looks, level in the chassis' frame.
      const q = s.chassis.rotation()
      const l = look.current
      l.inverse.x = -q.x
      l.inverse.y = -q.y
      l.inverse.z = -q.z
      l.inverse.w = q.w
      const d = rotateByQuat(l.inverse, camera.getWorldDirection(l.dir), l.local)
      if (Math.hypot(d.x, d.z) > 1e-3) l.target = headingToward(d.x, d.z)
      slew!.track(l.target, running, world.timestep)
    } else {
      // Q swings left, D right: the house turns counterclockwise seen from above for a negative strafe.
      slew?.step(swinging ? -axes.strafe : 0, running, world.timestep)
    }
    if (tipper) {
      // Z raises the bed, S lowers it; its gate swings under gravity, as the chassis leans.
      tipper.step(working ? axes.forward : 0, running, world.timestep)
      if (tipper.gate) {
        const q = s.chassis.rotation()
        const d = down.current
        d.inverse.x = -q.x
        d.inverse.y = -q.y
        d.inverse.z = -q.z
        d.inverse.w = q.w
        d.local.x = 0
        d.local.y = -1
        d.local.z = 0
        rotateByQuat(d.inverse, d.local, d.local)
        tipper.gate.step(tipper.angle, d.local.y, d.local.z, world.timestep)
      }
    }
    // Y / H drive the winches selected in the menu, this vehicle's or, hooked to the driven one, remote;
    // the others hold on their brakes. Unhooked, only the active vehicle's track their fairleads.
    const winches = vehicleWinches[id]
    const remoteInput = !isActive && isDriving()
    for (let i = 0; i < winches.length; i++) {
      const winch = winches[i]!
      if (!isActive && !winch.attached) continue
      const drive = (driving || remoteInput) && isDriven(winch) ? (driving ? axes : inputManager.readAxes()).winch : 0
      // Hooked to another vehicle's tow point: its chassis takes the pull back.
      const carrier = winch.anchor?.carrier?.vehicle as VehicleUnitId | undefined
      const towed = carrier ? vehicleChassis[carrier] : null
      if (carrier && !towed) winch.detach()
      stepVehicleWinch(winch, s.chassis, drive, world.timestep, groundAt, towed)
    }
    if (running) burnFuel(fuel, s, running, world.timestep, fuelScale)
    // Engine off: nothing burned, the readout drops to 0 at its next refresh.
    else fuel.consume(0, world.timestep)
    vehicleOdometers[id].step(s.forwardSpeed(), running, world.timestep)
    if (!isActive) return
    // Work mode: Q / D swing the house, Z / S tip the bed; neither drives.
    const pedal = (working ? Math.max(swinging ? Math.abs(axes.strafe) : 0, tipper ? Math.abs(axes.forward) : 0) : Math.abs(axes.forward)) > THROTTLE_DEADZONE
    writeTelemetry(vehicleTelemetry, id, s, !working && handbrake && pedal, fuel, running)
    vehicleTelemetry.crank = ignition.progress
    vehicleTelemetry.crankFailed = ignition.failed
    vehicleTelemetry.damage = damage.level
    vehicleTelemetry.damageCapacity = damage.capacity
    vehicleTelemetry.damageHits = damage.hits
    vehicleTelemetry.lastDamage = damage.lastHit
    vehicleTelemetry.blockedByEngine = !running && pedal
    // Zones work from the driver's seat only.
    let actor: Interactor | null = null
    if (driving) {
      if (interactor.current?.spec !== s.spec || interactor.current.vehicle !== id) interactor.current = createInteractor(id, s)
      actor = interactor.current
      const q = s.chassis.rotation()
      const p = s.chassis.translation()
      Object.assign(interactor.current.pose.q, q)
      Object.assign(interactor.current.pose.p, p)
      interactor.current.speed = s.forwardSpeed()
      const trailer = trailerOf(id)
      interactor.current.trailerBay = trailer !== null && trailerCargo[trailer].bay !== undefined
    }
    interactionSystem.update(actor, axes.use, world.timestep)
    publishOffer()
    publishTrailers(id, s, driving)
    publishCargo()
    publishWinch()
  })

  useAfterPhysicsStep((world) => {
    const s = sim.current
    const damage = vehicleDamage[id]
    damage.tick(world.timestep)
    if (!s || s.chassis.isSleeping() || carrierOf(id)) return
    // Hard hits on the body or the axle housings wear the vehicle, and so does slamming the bump stops.
    damage.hit(s.afterStep())
    damage.knock(s.knockSpeed)
    damage.bottomOut(s.bumpSpeed, s.spec.kind)
  })

  return spawnPosition
}
