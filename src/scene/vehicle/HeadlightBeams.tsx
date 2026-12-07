import { useFrame } from '@react-three/fiber'
import { Fragment, useMemo, useRef, type RefObject } from 'react'
import { Object3D, Vector3, type Group, type SpotLight } from 'three'
import type { Vec3 } from '@/game/core/math'
import { VEHICLE_UNITS, onHouse, pivotZOf, swingPoint, type VehicleUnitId } from '@/game/vehicle'
import { useFitStore } from '@/state/fitStore'
import { MAX_LIT_VEHICLES, useVehicleStore, vehicleSlew } from '@/state/vehicleStore'
import { headLampPosition } from './Headlights'
import { vehicleSpecs } from '@/state/liveSpecs'

const BEAM_INTENSITY = 90
/** Aim point, relative to the lamp: slightly down, far ahead. */
const AIM = { y: -1.2, z: -16 }
const SIDES = [-1, 1] as const

const tmp = new Vector3()
const swung: Vec3 = { x: 0, y: 0, z: 0 }
const aim: Vec3 = { x: 0, y: 0, z: 0 }
/** Head lamps of each vehicle, left then right, in chassis space. */
const LAMPS = Object.fromEntries(VEHICLE_UNITS.map((id) => [id, SIDES.map((side) => headLampPosition(vehicleSpecs[id], side))])) as Record<
  VehicleUnitId,
  ReturnType<typeof headLampPosition>[]
>

/**
 * Headlight beams of the lit vehicles, two spot lights each: every light costs each lit pixel,
 * even dark, and a change in the light count recompiles every material. One pair always stays
 * (dark when no vehicle is lit), so lighting a single vehicle, or switching vehicles, costs no
 * recompile; a pair is added only while a second or third vehicle is lit (`MAX_LIT_VEHICLES`).
 * Each frame a pair follows its vehicle's interpolated chassis, and its slewing house when the lamps ride on it.
 */
export const HeadlightBeams = ({ chassisRefs }: { chassisRefs: Record<VehicleUnitId, RefObject<Group | null>> }) => {
  const pairs = useVehicleStore((s) => Math.max(1, s.litOrder.length))
  const targets = useMemo(() => Array.from({ length: MAX_LIT_VEHICLES * SIDES.length }, () => new Object3D()), [])
  const beams = useRef<(SpotLight | null)[]>([])
  /** Color each beam was last given: parsed again only when the garage changes it. */
  const colors = useRef<string[]>([])

  useFrame(() => {
    const { litOrder } = useVehicleStore.getState()
    const fits = useFitStore.getState().vehicles
    for (let slot = 0; slot < pairs; slot++) {
      const id = litOrder[slot]
      // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
      const chassis = id ? chassisRefs[id].current : null
      chassis?.updateWorldMatrix(true, false)
      // Lamps on a slewing house turn with it about its ring's axis, as their lenses do (see `SlewGroup`).
      const slew = id ? vehicleSlew[id] : null
      const swing = slew && onHouse(slew.ring, LAMPS[id!][0]!.y) ? slew.angle : 0
      const pivot = slew ? pivotZOf(slew.ring) : 0
      for (let i = 0; i < SIDES.length; i++) {
        const k = slot * SIDES.length + i
        const beam = beams.current[k]
        if (!beam) continue
        if (!id || !chassis) {
          beam.intensity = 0
          continue
        }
        const lamp = LAMPS[id][i]!
        swingPoint(swing, lamp, swung, pivot)
        beam.position.copy(tmp.set(swung.x, swung.y, swung.z).applyMatrix4(chassis.matrixWorld))
        const target = targets[k]!
        aim.x = lamp.x
        aim.y = lamp.y + AIM.y
        aim.z = lamp.z + AIM.z
        swingPoint(swing, aim, swung, pivot)
        target.position.copy(tmp.set(swung.x, swung.y, swung.z).applyMatrix4(chassis.matrixWorld))
        target.updateMatrixWorld()
        beam.intensity = BEAM_INTENSITY
        const color = fits[id].headColor
        if (colors.current[k] !== color) {
          beam.color.set(color)
          colors.current[k] = color
        }
      }
    }
  })

  return (
    <>
      {targets.slice(0, pairs * SIDES.length).map((target, k) => (
        <Fragment key={k}>
          <primitive object={target} />
          <spotLight
            ref={(l) => {
              beams.current[k] = l
              colors.current[k] = ''
            }}
            target={target}
            intensity={0}
            distance={70}
            angle={0.55}
            penumbra={0.5}
            decay={1.3}
            color="#fff4d6"
          />
        </Fragment>
      ))}
    </>
  )
}
