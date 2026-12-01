import { useEffect, useMemo } from 'react'
import type { WinchSpec } from '@/game/winch'
import { metal } from './materials'

const RADIUS = 0.1
const WIDTH = 0.45

/** Winch drum: one cylinder across the vehicle, just inboard of its fairlead (front or rear). */
export const WinchView = ({ spec }: { spec: WinchSpec }) => {
  const material = useMemo(() => metal('#2b2e33', 0.45), [])
  useEffect(() => () => material.dispose(), [material])
  const { x, y, z } = spec.mount
  return (
    <mesh position={[x, y, z - Math.sign(z) * RADIUS]} rotation-z={Math.PI / 2} material={material}>
      <cylinderGeometry args={[RADIUS, RADIUS, WIDTH, 12]} />
    </mesh>
  )
}
