import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { FACTORY_HEAD, FACTORY_TAIL, UNLIT_SHADE } from '@/game/garage'
import type { TrailerId } from '@/game/trailer'
import { bodyBounds, type VehicleId, type VehicleSpec } from '@/game/vehicle'
import { useFitStore } from '@/state/fitStore'

const LAMP_X = 0.62
const LAMP_Y = 0.55

/** Head lamp of one side (-1 left, 1 right), in chassis space: flush with the body front, or where `lamps` sets it. */
export const headLampPosition = (spec: VehicleSpec, side: -1 | 1): { x: number; y: number; z: number } => {
  const head = spec.lamps?.head
  return head ? { x: side * head.x, y: head.y, z: head.z } : { x: side * LAMP_X, y: spec.lampY ?? LAMP_Y, z: bodyBounds(spec).min.z }
}

/**
 * Emissive head and tail lenses; the beams are cast by the shared pool (see `HeadlightBeams`). Tail
 * lenses only (`tailOnly`) on a trailer, lit with its towing vehicle's lights: no light cast either way.
 * Lens colors as fitted in the garage; unlit, a darker shade of them.
 */
export const Headlights = ({
  spec,
  on,
  tailOnly = false,
  headColor = FACTORY_HEAD,
  tailColor = FACTORY_TAIL,
}: {
  spec: VehicleSpec
  on: boolean
  tailOnly?: boolean
  headColor?: string
  tailColor?: string
}) => {
  // Flush with the body ends, or where `lamps` sets them.
  const { min, max } = bodyBounds(spec)
  const { lamps } = spec
  const front = lamps?.head.z ?? min.z
  const rear = lamps?.tail.z ?? max.z
  const lampY = lamps?.head.y ?? spec.lampY ?? LAMP_Y
  const lampX = lamps?.head.x ?? LAMP_X
  const tail = lamps?.tail ?? spec.tailLamps ?? { x: 0.75, y: lampY }
  const pillars = spec.tailLampPillars
  const lenses = useMemo(
    () => ({
      head: new MeshBasicMaterial({ color: '#5a5a50' }),
      tail: new MeshBasicMaterial({ color: '#4a1010' }),
      bar: new MeshBasicMaterial({ color: '#2b2e33' }),
    }),
    [],
  )
  useEffect(() => () => Object.values(lenses).forEach((m) => m.dispose()), [lenses])
  useEffect(() => {
    lenses.head.color.set(headColor)
    lenses.tail.color.set(tailColor)
    if (!on) {
      lenses.head.color.multiplyScalar(UNLIT_SHADE)
      lenses.tail.color.multiplyScalar(UNLIT_SHADE)
    }
  }, [on, lenses, headColor, tailColor])

  return (
    <group>
      {!tailOnly &&
        [-1, 1].map((side) => (
        <mesh key={side} material={lenses.head} position={[side * lampX, lampY, front]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.11, 0.11, 0.06, 14]} />
        </mesh>
      ))}
      {[-1, 1].map((side) =>
        pillars ? (
          <mesh key={side} material={lenses.tail} position={[side * pillars.x, pillars.y, rear]}>
            <boxGeometry args={[0.1, pillars.height, 0.05]} />
          </mesh>
        ) : (
          <mesh key={side} material={lenses.tail} position={[side * tail.x, tail.y, rear]}>
            <boxGeometry args={[0.22, 0.12, 0.05]} />
          </mesh>
        ),
      )}
      {spec.tailLamps && (
        // The bar carrying them across the frame end.
        <mesh material={lenses.bar} position={[0, tail.y, rear - 0.05]}>
          <boxGeometry args={[tail.x * 2 + 0.1, 0.06, 0.05]} />
        </mesh>
      )}
    </group>
  )
}

/** A vehicle's lamps, in the colors the garage fitted: only they re-render on a fit change. */
export const VehicleHeadlights = ({ id, spec, on }: { id: VehicleId; spec: VehicleSpec; on: boolean }) => {
  const fit = useFitStore((s) => s.vehicles[id])
  return <Headlights spec={spec} on={on} headColor={fit.headColor} tailColor={fit.tailColor} />
}

/** A trailer's tail lamps, in the color the garage fitted. */
export const TrailerTailLights = ({ id, spec, on }: { id: TrailerId; spec: VehicleSpec; on: boolean }) => {
  const tailColor = useFitStore((s) => s.trailers[id].tailColor)
  return <Headlights spec={spec} on={on} tailOnly tailColor={tailColor} />
}
