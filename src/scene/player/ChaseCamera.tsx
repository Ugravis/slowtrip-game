import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { Quaternion, Vector3, type Group } from 'three'
import { DEFAULT_CHASE_SETTINGS, createChaseState, easeBack, updateChase, type ChaseSettings } from '@/game/camera/chaseCamera'
import { inputManager } from '@/game/input'
import { TRAILER_UNITS, type TrailerUnitId } from '@/game/trailer'
import { VEHICLE_UNITS, bodyBounds, headingOf, type VehicleUnitId } from '@/game/vehicle'
import { trailerViews } from '@/scene/trailer/trailerViews'
import { useDebugStore } from '@/state/debugStore'
import { isGarageOpen } from '@/state/garageStore'
import { usePlayerStore } from '@/state/playerStore'
import { towedBehind } from '@/state/towBarStore'
import { rearViewOffered } from '@/state/vehicleViews'
import { useTrailerStore } from '@/state/trailerStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

const MAX_DT = 0.1
const UP = new Vector3(0, 1, 0)
/** Rear view: closer in, the pivot on the rear end of the train. */
const REAR_SETTINGS: ChaseSettings = { ...DEFAULT_CHASE_SETTINGS, distance: 6, minDistance: 2.5 }

/** Chassis-space rear end (z grows rearward) of each body, vehicles and trailers. */
const REAR_Z: Record<VehicleUnitId | TrailerUnitId, number> = Object.fromEntries([
  ...VEHICLE_UNITS.map((id) => [id, bodyBounds(vehicleSpecs[id]).max.z]),
  ...TRAILER_UNITS.map((id) => [id, bodyBounds(trailerSpecs[id]).max.z]),
]) as Record<VehicleUnitId | TrailerUnitId, number>
/** Chassis-space front end of each vehicle: the rear of the train when it is towed backward on a bar. */
const FRONT_Z = Object.fromEntries(VEHICLE_UNITS.map((id) => [id, bodyBounds(vehicleSpecs[id]).min.z])) as Record<VehicleUnitId, number>

interface Props {
  chassisRefs: Record<VehicleUnitId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * Third-person camera orbiting the driven vehicle; mouse / touch drag orbits, the wheel / pinch zooms, it
 * swings back behind when driving. The rear view orbits the rear end of the train instead (the coupled
 * trailer's, else the vehicle's), looking forward along it. Each view keeps its own angle and zoom, eased back on a vehicle change.
 */
export const ChaseCamera = ({ chassisRefs, groundAt }: Props) => {
  const camera = useThree((s) => s.camera)
  const chase = useRef(createChaseState())
  const rear = useRef(createChaseState(0, REAR_SETTINGS.distance))
  const tmp = useMemo(
    () => ({ position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(), offset: new Vector3(), started: null as 'chase' | 'rear' | null, vehicle: null as VehicleUnitId | null, garage: false }),
    [],
  )

  useFrame((_, delta) => {
    const { mode, vehicleView } = usePlayerStore.getState()
    // In the garage (its opening frame): kept where it is, then swung smoothly back behind on the way out.
    if (isGarageOpen()) {
      tmp.garage = true
      return
    }
    if (useDebugStore.getState().cameraMode !== 'player' || mode !== 'driving' || vehicleView === 'cockpit') {
      // Back behind the vehicle on the next activation.
      tmp.started = null
      return
    }
    // Trailer uncoupled from a short vehicle: no rear view any more.
    if (vehicleView === 'rear' && !rearViewOffered()) {
      usePlayerStore.getState().setView('chase')
      return
    }
    const active = useVehicleStore.getState().active
    // Another vehicle: both views swing smoothly back behind it, at their starting angle and zoom.
    if (active !== tmp.vehicle) {
      if (tmp.vehicle !== null) {
        easeBack(chase.current, DEFAULT_CHASE_SETTINGS.distance)
        easeBack(rear.current, REAR_SETTINGS.distance)
      }
      tmp.vehicle = active
    }
    const coupled = vehicleView === 'rear' ? useTrailerStore.getState().coupled : null
    // No trailer: a vehicle towed on a bar ends the train (the one behind, when the bar is on the rear eye).
    const bar = vehicleView === 'rear' && !coupled ? towedBehind(active) : undefined
    const body = coupled ? trailerViews[coupled] : bar ? chassisRefs[bar.towed].current : chassisRefs[active].current
    if (!body) return
    const frame = inputManager.consumeFrame()
    // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
    body.updateWorldMatrix(true, false)
    body.matrixWorld.decompose(tmp.position, tmp.quaternion, tmp.scale)
    // Towed backward (on its rear eye), its front end trails: the train's heading is its own turned about.
    const backward = bar?.end === 'rear'
    const heading = headingOf(tmp.quaternion) + (backward ? Math.PI : 0)
    if (vehicleView === 'rear') {
      // The rear end, level: the body's pitch must not swing the pivot up or down.
      tmp.offset.set(0, 0, bar ? (backward ? -FRONT_Z[bar.towed] : REAR_Z[bar.towed]) : REAR_Z[coupled ?? active])
      tmp.position.add(tmp.offset.applyAxisAngle(UP, heading))
    }
    const s = vehicleView === 'rear' ? rear.current : chase.current
    if (tmp.started !== vehicleView) {
      s.heading = heading
      s.orbitYaw = 0
      tmp.started = vehicleView
    }
    if (tmp.garage) {
      tmp.garage = false
      easeBack(s, vehicleView === 'rear' ? REAR_SETTINGS.distance : DEFAULT_CHASE_SETTINGS.distance)
    }
    updateChase(
      s,
      { position: tmp.position, heading, speed: vehicleTelemetry.speed },
      { yaw: frame.lookYaw, pitch: frame.lookPitch, zoom: frame.zoom, held: frame.lookHeld },
      vehicleView === 'rear' ? REAR_SETTINGS : DEFAULT_CHASE_SETTINGS,
      groundAt,
      Math.min(delta, MAX_DT),
    )
    camera.position.set(s.position.x, s.position.y, s.position.z)
    camera.lookAt(s.lookAt.x, s.lookAt.y, s.lookAt.z)
  })

  return null
}
