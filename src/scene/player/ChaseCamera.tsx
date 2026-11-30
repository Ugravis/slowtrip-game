import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { Quaternion, Vector3, type Group } from 'three'
import { DEFAULT_CHASE_SETTINGS, createChaseState, updateChase } from '@/game/camera/chaseCamera'
import { inputManager } from '@/game/input'
import { headingOf, type VehicleId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'

const MAX_DT = 0.1

interface Props {
  chassisRefs: Record<VehicleId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/** Third-person camera orbiting the driven vehicle; mouse / touch drag orbits, it swings back behind when driving. */
export const ChaseCamera = ({ chassisRefs, groundAt }: Props) => {
  const camera = useThree((s) => s.camera)
  const state = useRef(createChaseState())
  const tmp = useMemo(() => ({ position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(), started: false }), [])

  useFrame((_, delta) => {
    const { mode, vehicleView } = usePlayerStore.getState()
    if (useDebugStore.getState().cameraMode !== 'player' || mode !== 'driving' || vehicleView !== 'chase') {
      // Back behind the vehicle on the next activation.
      tmp.started = false
      return
    }
    const chassis = chassisRefs[useVehicleStore.getState().active].current
    if (!chassis) return
    const frame = inputManager.consumeFrame()
    // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
    chassis.updateWorldMatrix(true, false)
    chassis.matrixWorld.decompose(tmp.position, tmp.quaternion, tmp.scale)
    const heading = headingOf(tmp.quaternion)
    const s = state.current
    if (!tmp.started) {
      s.heading = heading
      s.orbitYaw = 0
      tmp.started = true
    }
    updateChase(
      s,
      { position: tmp.position, heading, speed: vehicleTelemetry.speed },
      { yaw: frame.lookYaw, pitch: frame.lookPitch },
      DEFAULT_CHASE_SETTINGS,
      groundAt,
      Math.min(delta, MAX_DT),
    )
    camera.position.set(s.position.x, s.position.y, s.position.z)
    camera.lookAt(s.lookAt.x, s.lookAt.y, s.lookAt.z)
  })

  return null
}
