import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { Euler, Quaternion, Vector3, type Group } from 'three'
import { createCockpitLook, updateCockpitLook } from '@/game/camera/cockpitCamera'
import { inputManager } from '@/game/input'
import { driverEye } from '@/game/player'
import { VEHICLES, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'

const MAX_DT = 0.1
const EYES = Object.fromEntries(VEHICLE_IDS.map((id) => [id, driverEye(VEHICLES[id].spec)])) as Record<VehicleId, ReturnType<typeof driverEye>>

/** Driver's-seat camera: rides with the chassis (pitch and roll included); mouse / touch drag turns the head. */
export const CockpitCamera = ({ chassisRefs }: { chassisRefs: Record<VehicleId, RefObject<Group | null>> }) => {
  const camera = useThree((s) => s.camera)
  const look = useRef(createCockpitLook())
  const tmp = useMemo(() => ({ eye: new Vector3(), chassisQuat: new Quaternion(), head: new Quaternion(), euler: new Euler(0, 0, 0, 'YXZ'), active: false }), [])

  useFrame((_, delta) => {
    const { mode, vehicleView } = usePlayerStore.getState()
    const active = useDebugStore.getState().cameraMode === 'player' && mode === 'driving' && vehicleView === 'cockpit'
    // Eyes on the road each time the view is taken.
    if (active && !tmp.active) look.current = createCockpitLook()
    tmp.active = active
    if (!active) return
    const id = useVehicleStore.getState().active
    const chassis = chassisRefs[id].current
    if (!chassis) return
    const frame = inputManager.consumeFrame()
    const l = look.current
    updateCockpitLook(l, { yaw: frame.lookYaw, pitch: frame.lookPitch }, vehicleTelemetry.speed, Math.min(delta, MAX_DT))
    // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
    chassis.updateWorldMatrix(true, false)
    const e = EYES[id]
    camera.position.copy(tmp.eye.set(e.x, e.y, e.z).applyMatrix4(chassis.matrixWorld))
    chassis.getWorldQuaternion(tmp.chassisQuat)
    tmp.head.setFromEuler(tmp.euler.set(l.pitch, l.yaw, 0, 'YXZ'))
    camera.quaternion.multiplyQuaternions(tmp.chassisQuat, tmp.head)
  })

  return null
}
