import { useEffect, useMemo } from 'react'
import type { WinchSpec } from '@/game/winch'
import { KitPart, WINCH_PART, WithKit } from '@/scene/parts/partsKit'
import { metal } from './materials'

const RADIUS = 0.1
const WIDTH = 0.45

/** Winch drum: one cylinder across the vehicle, just inboard of its fairlead (front or rear). */
export const WinchView = ({ spec, kit = false }: { spec: WinchSpec; kit?: boolean }) => {
  const material = useMemo(() => metal('#2b2e33', 0.45), [])
  useEffect(() => () => material.dispose(), [material])
  const { x, y, z } = spec.mount
  const drum = (
    <mesh position={[x, y, z - Math.sign(z) * RADIUS]} rotation-z={Math.PI / 2} material={material}>
      <cylinderGeometry args={[RADIUS, RADIUS, WIDTH, 12]} />
    </mesh>
  )
  // The kit's winch is built for the front: turned round at the rear.
  return (
    <WithKit use={kit} fallback={drum}>
      <KitPart name={WINCH_PART} position={[x, y, z]} rotation={[0, z > 0 ? Math.PI : 0, 0]} fallback={drum} />
    </WithKit>
  )
}
