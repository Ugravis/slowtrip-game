import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import { Box3, Vector3, type Group } from 'three'

/** Grid pitch and the size every item is scaled to fit, in meters. */
export const CELL = 1.8
export const FIT = 0.9

/** Scales and centers its content into a `size` cube, once drawn. */
export const Fit = ({ size: fit = FIT, children }: { size?: number; children: ReactNode }) => {
  const outer = useRef<Group>(null)
  const inner = useRef<Group>(null)
  const done = useRef(false)
  // On the first frame: the kit's meshes are attached by then.
  useFrame(() => {
    if (done.current || !outer.current || !inner.current) return
    done.current = true
    inner.current.updateWorldMatrix(true, true)
    const box = new Box3().setFromObject(inner.current)
    const size = box.getSize(new Vector3())
    const scale = fit / Math.max(size.x, size.y, size.z, 1e-3)
    outer.current.scale.setScalar(scale)
    // Box in world space, the outer group unscaled yet: back to its own space by its position.
    const at = outer.current.getWorldPosition(new Vector3())
    inner.current.position.copy(box.getCenter(new Vector3()).sub(at).negate())
  })
  return (
    <group ref={outer}>
      <group ref={inner}>{children}</group>
    </group>
  )
}

/** One item fitted in its cell, its label under it. */
export const Cell = ({ name, node, x, z, size }: { name: string; node: ReactNode; x: number; z: number; size?: number }) => (
  <group position={[x, 0.6, z]}>
    <Fit size={size}>{node}</Fit>
    <Html position={[0, -0.55, 0]} center className="parts-label">
      {name}
    </Html>
  </group>
)
