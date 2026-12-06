import { useFrame } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import type { Group } from 'three'
import { pivotZOf, type Slew } from '@/game/vehicle'

/**
 * Children turning with a slewing house about its ring's axis (see `Slew`), children in chassis space. Without a
 * slew, or with `fixed`, a plain group.
 */
export const SlewGroup = ({ slew, fixed = false, children }: { slew: Slew | null; fixed?: boolean; children: ReactNode }) => {
  const ref = useRef<Group>(null)
  const turning = slew !== null && !fixed
  const pivot = turning ? pivotZOf(slew.ring) : 0
  useFrame(() => {
    if (turning && ref.current) ref.current.rotation.y = slew.angle
  })
  return (
    <group ref={ref} position-z={pivot}>
      <group position-z={-pivot}>{children}</group>
    </group>
  )
}
