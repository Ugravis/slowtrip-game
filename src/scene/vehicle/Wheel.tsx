import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial, type BufferGeometry, type Group, type Material } from 'three'
import { loadColor, type WheelState } from '@/game/vehicle'

export interface WheelHandles {
  /** Positioned at the hub; rotated around Y for steering. */
  pivot: Group | null
  /** Spins around the axle (X). */
  spin: Group | null
  tire: MeshStandardMaterial
}

interface Props {
  side: -1 | 1
  tire: BufferGeometry
  rim: BufferGeometry
  rimMaterial: Material
  handles: WheelHandles
}

/** One wheel: the tire's color shows its load (see `loadColor`). */
export const Wheel = ({ side, tire, rim, rimMaterial, handles }: Props) => {
  useEffect(() => () => handles.tire.dispose(), [handles])
  return (
    <group ref={(g) => void (handles.pivot = g)}>
      <group ref={(g) => void (handles.spin = g)}>
        <mesh geometry={tire} material={handles.tire} />
        {/* Rim faces outward. */}
        <mesh geometry={rim} material={rimMaterial} position-x={side * 0.02} />
      </group>
    </group>
  )
}

export const useWheelHandles = (count: number): WheelHandles[] =>
  useMemo(
    () =>
      Array.from({ length: count }, () => ({
        pivot: null,
        spin: null,
        tire: new MeshStandardMaterial({ roughness: 0.95 }),
      })),
    [count],
  )

/** Darkened load color: still reads as rubber, but the load shows at a glance. */
const TIRE_SHADE = 0.55

export const updateWheel = (h: WheelHandles, s: WheelState, staticLoad: number): void => {
  if (!h.pivot || !h.spin) return
  h.pivot.rotation.y = -s.steer
  h.spin.rotation.x = s.rotation
  const [r, g, b] = loadColor(s.load / staticLoad, s.inContact)
  h.tire.color.setRGB(r * TIRE_SHADE, g * TIRE_SHADE, b * TIRE_SHADE)
}
