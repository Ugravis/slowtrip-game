import { useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { Vec3 } from '@/game/core/math'
import { NEUTRAL_AXES, inputManager } from '@/game/input'
import { Parking, headingOf, spawnSlot, writeTelemetry, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { isDriving } from '@/state/playerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'

/** Drop height above the ground when (re)spawning, so the wheels settle onto the springs. */
const DROP_HEIGHT = 1.4
const THROTTLE_DEADZONE = 0.05

/**
 * Shared per-vehicle plumbing: live tuning, respawn / upright requests, and the
 * fixed-step drive loop. Only the active vehicle gets the driver's input and
 * writes the telemetry; the others idle on their parking brake and, once settled,
 * sleep without being stepped (see `Parking`).
 * Call it after the effect that creates the simulation.
 */
export const useVehicleLoop = (
  id: VehicleId,
  sim: RefObject<VehicleSim | null>,
  spawn: Vec3,
  groundAt: (x: number, z: number) => number,
): (() => Vec3) => {
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const uprightToken = useVehicleStore((s) => s.uprightToken)
  const handledUpright = useRef(uprightToken)
  const teleport = useVehicleStore((s) => s.teleport)
  const handledTeleport = useRef(teleport.token)
  const { chassis } = spawnSlot(id)
  const parking = useRef<{ sim: VehicleSim; parking: Parking } | null>(null)

  const spawnPosition = useCallback((): Vec3 => {
    const x = spawn.x + chassis.x
    const z = spawn.z + chassis.z
    return { x, y: groundAt(x, z) + DROP_HEIGHT, z }
  }, [spawn.x, spawn.z, chassis.x, chassis.z, groundAt])

  useEffect(() => {
    sim.current?.resetPose(spawnPosition(), 0)
  }, [sim, spawnPosition, respawnToken])

  useEffect(() => {
    const s = sim.current
    if (!s || uprightToken === handledUpright.current) return
    handledUpright.current = uprightToken
    if (useVehicleStore.getState().active !== id) return
    const p = s.chassis.translation()
    s.resetPose({ x: p.x, y: groundAt(p.x, p.z) + DROP_HEIGHT, z: p.z }, headingOf(s.chassis.rotation()))
  }, [id, sim, uprightToken, groundAt])

  useEffect(() => {
    const s = sim.current
    if (!s || teleport.token === handledTeleport.current) return
    handledTeleport.current = teleport.token
    if (useVehicleStore.getState().active !== id) return
    s.resetPose({ x: teleport.x, y: groundAt(teleport.x, teleport.z) + DROP_HEIGHT, z: teleport.z }, teleport.yaw)
  }, [id, sim, teleport, groundAt])

  useEffect(
    () =>
      useDebugStore.subscribe((s, prev) => {
        if (s.vehicle[id] === prev.vehicle[id]) return
        sim.current?.applyTuning(s.vehicle[id])
        // New springs or grip: let a parked vehicle settle on them.
        for (const b of sim.current?.bodies ?? []) b.wakeUp()
      }),
    [id, sim],
  )

  useBeforePhysicsStep((world) => {
    const s = sim.current
    if (!s) return
    const { active, vehicles } = useVehicleStore.getState()
    const isActive = active === id
    if (parking.current?.sim !== s) parking.current = { sim: s, parking: new Parking(s.bodies) }
    if (!parking.current.parking.update(!isActive && vehicles[id].handbrake, world.timestep)) return
    // Driving keys only reach the active vehicle, and only while its driver sits in it with the camera on.
    const axes = isActive && isDriving() ? inputManager.readAxes() : NEUTRAL_AXES
    const toggles = vehicles[id]
    const { handbrake } = toggles
    s.step(
      { throttle: axes.forward, steer: axes.strafe, handbrake, drivetrain: toggles, tirePressure: toggles.tirePressure, rearSteer: toggles.rearSteer },
      useDebugStore.getState().vehicle[id],
      world.timestep,
    )
    if (isActive) writeTelemetry(vehicleTelemetry, id, s, handbrake && Math.abs(axes.forward) > THROTTLE_DEADZONE)
  })

  useAfterPhysicsStep(() => {
    const s = sim.current
    if (s && !s.chassis.isSleeping()) s.afterStep()
  })

  return spawnPosition
}
