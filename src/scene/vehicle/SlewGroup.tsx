import { useFrame } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import type { Group } from 'three'
import type { Slew } from '@/game/vehicle'

/** Children turning with a slewing house about the chassis' Y axis (see `Slew`). Without a slew, a plain group. */
export const SlewGroup = ({ slew, children }: { slew: Slew | null; children: ReactNode }) => {
  const ref = useRef<Group>(null)
  useFrame(() => {
    if (slew && ref.current) ref.current.rotation.y = slew.angle
  })
  return <group ref={ref}>{children}</group>
}
