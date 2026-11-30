import { useFrame } from '@react-three/fiber'
import { Fragment, useMemo, useRef, type RefObject } from 'react'
import { Object3D, Vector3, type Group, type SpotLight } from 'three'
import { VEHICLES, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'
import { MAX_LIT_VEHICLES, useVehicleStore } from '@/state/vehicleStore'
import { headLampPosition } from './Headlights'

const BEAM_INTENSITY = 90
/** Aim point, relative to the lamp: slightly down, far ahead. */
const AIM = { y: -1.2, z: -16 }
const SIDES = [-1, 1] as const

const tmp = new Vector3()
/** Head lamps of each vehicle, left then right, in chassis space. */
const LAMPS = Object.fromEntries(VEHICLE_IDS.map((id) => [id, SIDES.map((side) => headLampPosition(VEHICLES[id].spec, side))])) as Record<
  VehicleId,
  ReturnType<typeof headLampPosition>[]
>

/**
 * Headlight beams of the lit vehicles, two spot lights each: every light costs each lit pixel,
 * even dark, and a change in the light count recompiles every material. One pair always stays
 * (dark when no vehicle is lit), so lighting a single vehicle, or switching vehicles, costs no
 * recompile; a pair is added only while a second or third vehicle is lit (`MAX_LIT_VEHICLES`).
 * Each frame a pair follows its vehicle's interpolated chassis.
 */
export const HeadlightBeams = ({ chassisRefs }: { chassisRefs: Record<VehicleId, RefObject<Group | null>> }) => {
  const pairs = useVehicleStore((s) => Math.max(1, s.litOrder.length))
  const targets = useMemo(() => Array.from({ length: MAX_LIT_VEHICLES * SIDES.length }, () => new Object3D()), [])
  const beams = useRef<(SpotLight | null)[]>([])

  useFrame(() => {
    const { litOrder } = useVehicleStore.getState()
    for (let slot = 0; slot < pairs; slot++) {
      const id = litOrder[slot]
      // Physics runs first (negative priority), so the interpolated pose of this frame is already set.
      const chassis = id ? chassisRefs[id].current : null
      chassis?.updateWorldMatrix(true, false)
      for (let i = 0; i < SIDES.length; i++) {
        const k = slot * SIDES.length + i
        const beam = beams.current[k]
        if (!beam) continue
        if (!id || !chassis) {
          beam.intensity = 0
          continue
        }
        const lamp = LAMPS[id][i]!
        beam.position.copy(tmp.set(lamp.x, lamp.y, lamp.z).applyMatrix4(chassis.matrixWorld))
        const target = targets[k]!
        target.position.copy(tmp.set(lamp.x, lamp.y + AIM.y, lamp.z + AIM.z).applyMatrix4(chassis.matrixWorld))
        target.updateMatrixWorld()
        beam.intensity = BEAM_INTENSITY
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
