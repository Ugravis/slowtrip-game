import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { Euler, Quaternion, Vector3, type Group } from 'three'
import { cockpitEyeAt, createCockpitLook, updateCockpitLook, type CockpitHead } from '@/game/camera/cockpitCamera'
import { inputManager } from '@/game/input'
import { EYE_FROM_NECK, VEHICLE_UNITS, cockpitWindowX, neckPivot, onHouse, pivotZOf, type VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore, vehicleSlew, vehicleTelemetry } from '@/state/vehicleStore'
import { vehicleSpecs } from '@/state/liveSpecs'

const MAX_DT = 0.1
/** The seated mannequin's head in each vehicle: the eyes swing about its neck (see `cockpitEyeAt`). */
const HEADS = Object.fromEntries(
  VEHICLE_UNITS.map((id) => {
    const { cockpit, body } = vehicleSpecs[id]
    return [id, { neck: neckPivot(cockpit, { x: 0, y: 0, z: 0 }), eye: { ...EYE_FROM_NECK }, windowX: cockpitWindowX(cockpit, body) }]
  }),
) as Record<VehicleUnitId, CockpitHead>
/** Near plane in the cab: chest, arms and wheel stay whole up close. The other cameras keep theirs. */
const COCKPIT_NEAR = 0.05

/** Driver's-seat camera: rides with the chassis (pitch and roll included); mouse / touch drag turns the head. */
export const CockpitCamera = ({ chassisRefs }: { chassisRefs: Record<VehicleUnitId, RefObject<Group | null>> }) => {
  const camera = useThree((s) => s.camera)
  const look = useRef(createCockpitLook())
  const tmp = useMemo(() => ({ eye: new Vector3(), local: { x: 0, y: 0, z: 0 }, near: 0.1, chassisQuat: new Quaternion(), swing: new Quaternion(), up: new Vector3(0, 1, 0), head: new Quaternion(), euler: new Euler(0, 0, 0, 'YXZ'), active: false, vehicle: null as VehicleUnitId | null }), [])

  useFrame((_, delta) => {
    const { mode, vehicleView } = usePlayerStore.getState()
    const active = useDebugStore.getState().cameraMode === 'player' && mode === 'driving' && vehicleView === 'cockpit'
    // Eyes on the road each time the view is taken.
    if (active !== tmp.active) {
      if (active) {
        look.current = createCockpitLook()
        tmp.near = camera.near
        camera.near = COCKPIT_NEAR
      } else camera.near = tmp.near
      camera.updateProjectionMatrix()
    }
    tmp.active = active
    if (!active) return
    const id = useVehicleStore.getState().active
    // Another vehicle: eyes on the road.
    if (id !== tmp.vehicle) {
      look.current = createCockpitLook()
      tmp.vehicle = id
    }
    const chassis = chassisRefs[id].current
    if (!chassis) return
    const frame = inputManager.consumeFrame()
    const l = look.current
    updateCockpitLook(l, { yaw: frame.lookYaw, pitch: frame.lookPitch, held: frame.lookHeld }, vehicleTelemetry.speed, Math.min(delta, MAX_DT))
    // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
    chassis.updateWorldMatrix(true, false)
    const e = cockpitEyeAt(HEADS[id], l, tmp.local)
    // A slewing house carries the cab about its ring's axis; a turret leaves it on the hull.
    const slew = vehicleSlew[id]
    const angle = slew && onHouse(slew.ring, vehicleSpecs[id].cockpit?.hip.y ?? 0) ? slew.angle : 0
    const pivot = slew ? pivotZOf(slew.ring) : 0
    tmp.swing.setFromAxisAngle(tmp.up, angle)
    tmp.eye.set(e.x, e.y, e.z - pivot).applyQuaternion(tmp.swing)
    tmp.eye.z += pivot
    camera.position.copy(tmp.eye.applyMatrix4(chassis.matrixWorld))
    chassis.getWorldQuaternion(tmp.chassisQuat).multiply(tmp.swing)
    tmp.head.setFromEuler(tmp.euler.set(l.pitch, l.yaw, 0, 'YXZ'))
    camera.quaternion.multiplyQuaternions(tmp.chassisQuat, tmp.head)
  })

  return null
}
