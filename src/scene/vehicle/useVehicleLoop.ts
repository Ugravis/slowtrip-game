import { useBeforePhysicsStep } from '@react-three/rapier'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { Vec3 } from '@/game/core/math'
import { NEUTRAL_AXES, inputManager } from '@/game/input'
import { VEHICLES, headingOf, writeTelemetry, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'

/** Drop height above the ground when (re)spawning, so the wheels settle onto the springs. */
const DROP_HEIGHT = 1.4
const THROTTLE_DEADZONE = 0.05

/**
 * Shared per-vehicle plumbing: live tuning, respawn / upright requests, and the
 * fixed-step drive loop. Only the active vehicle gets the driver's input and
 * writes the telemetry; the others idle on their parking brake.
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
  const { spawnOffset } = VEHICLES[id]

  const spawnPosition = useCallback((): Vec3 => {
    const x = spawn.x + spawnOffset.x
    const z = spawn.z + spawnOffset.z
    return { x, y: groundAt(x, z) + DROP_HEIGHT, z }
  }, [spawn.x, spawn.z, spawnOffset.x, spawnOffset.z, groundAt])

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

  useEffect(
    () =>
      useDebugStore.subscribe((s, prev) => {
        if (s.vehicle[id] !== prev.vehicle[id]) sim.current?.applyTuning(s.vehicle[id])
      }),
    [id, sim],
  )

  useBeforePhysicsStep((world) => {
    const s = sim.current
    if (!s) return
    const { active, vehicles } = useVehicleStore.getState()
    const isActive = active === id
    // Driving keys only reach the active vehicle, and only while its camera is on.
    const axes = isActive && useDebugStore.getState().cameraMode === 'player' ? inputManager.readAxes() : NEUTRAL_AXES
    const { handbrake } = vehicles[id]
    s.step({ throttle: axes.forward, steer: axes.strafe, handbrake }, useDebugStore.getState().vehicle[id], world.timestep)
    if (isActive) writeTelemetry(vehicleTelemetry, id, s, handbrake && Math.abs(axes.forward) > THROTTLE_DEADZONE)
  })

  return spawnPosition
}
