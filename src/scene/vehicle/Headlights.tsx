import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { bodyBounds, type VehicleSpec } from '@/game/vehicle'

const LAMP_X = 0.62
const LAMP_Y = 0.55

/** Head lamp of one side (-1 left, 1 right), in chassis space: flush with the body front. */
export const headLampPosition = (spec: VehicleSpec, side: -1 | 1): { x: number; y: number; z: number } => ({
  x: side * LAMP_X,
  y: spec.lampY ?? LAMP_Y,
  z: bodyBounds(spec).min.z,
})

/**
 * Emissive head and tail lenses; the beams are cast by the shared pool (see `HeadlightBeams`). Tail
 * lenses only (`tailOnly`) on a trailer, lit with its towing vehicle's lights: no light cast either way.
 */
export const Headlights = ({ spec, on, tailOnly = false }: { spec: VehicleSpec; on: boolean; tailOnly?: boolean }) => {
  // Flush with the body ends.
  const { min, max } = bodyBounds(spec)
  const front = min.z
  const rear = max.z
  const lampY = spec.lampY ?? LAMP_Y
  const tail = spec.tailLamps ?? { x: 0.75, y: lampY }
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
    lenses.head.color.set(on ? '#fffbe8' : '#5a5a50')
    lenses.tail.color.set(on ? '#ff2a1a' : '#4a1010')
  }, [on, lenses])

  return (
    <group>
      {!tailOnly &&
        [-1, 1].map((side) => (
        <mesh key={side} material={lenses.head} position={[side * LAMP_X, lampY, front]} rotation-x={Math.PI / 2}>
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
