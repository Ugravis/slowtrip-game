import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial, Object3D } from 'three'
import { bodyBounds, type VehicleSpec } from '@/game/vehicle'

const LAMP_X = 0.62
const LAMP_Y = 0.55
const BEAM_INTENSITY = 90
/** Aim point, relative to the lamp: slightly down, far ahead. */
const AIM = { y: -1.2, z: -16 }

/**
 * Two spot lights plus emissive lenses. Lights stay mounted and only their
 * intensity changes: adding or removing lights would recompile every material.
 */
export const Headlights = ({ spec, on }: { spec: VehicleSpec; on: boolean }) => {
  // Flush with the body ends.
  const { min, max } = bodyBounds(spec)
  const front = min.z
  const rear = max.z
  const targets = useMemo(() => [new Object3D(), new Object3D()], [])
  const lenses = useMemo(
    () => ({
      head: new MeshBasicMaterial({ color: '#5a5a50' }),
      tail: new MeshBasicMaterial({ color: '#4a1010' }),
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
      {[-1, 1].map((side, i) => (
        <group key={side} position={[side * LAMP_X, LAMP_Y, front]}>
          <mesh material={lenses.head} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.11, 0.11, 0.06, 14]} />
          </mesh>
          <primitive object={targets[i]!} position={[0, AIM.y, AIM.z]} />
          <spotLight
            target={targets[i]}
            intensity={on ? BEAM_INTENSITY : 0}
            distance={70}
            angle={0.55}
            penumbra={0.5}
            decay={1.3}
            color="#fff4d6"
          />
        </group>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} material={lenses.tail} position={[side * 0.75, LAMP_Y, rear]}>
          <boxGeometry args={[0.22, 0.12, 0.05]} />
        </mesh>
      ))}
    </group>
  )
}
