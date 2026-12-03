import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Matrix4, MeshStandardMaterial, Quaternion, Vector3, type InstancedMesh } from 'three'
import type { LabBollard } from '@/game/world/testLab'
import type { Anchor } from '@/game/winch'
import { anchorRegistry } from '@/state/winchStore'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

/**
 * Recovery bollards: one instanced cylinder mesh, one static collider each. Also registers
 * the map's winch anchors (bollards and props) while the lab is loaded.
 */
export const LabBollards = ({ bollards, anchors }: { bollards: LabBollard[]; anchors: Anchor[] }) => {
  const mesh = useRef<InstancedMesh>(null)
  const material = useMemo(() => new MeshStandardMaterial({ color: '#e0b020', metalness: 0.6, roughness: 0.45 }), [])
  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    for (const a of anchors) anchorRegistry.add(a)
    return () => {
      for (const a of anchors) anchorRegistry.remove(a.id)
    }
  }, [anchors])

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const matrix = new Matrix4()
    const q = new Quaternion()
    const p = new Vector3()
    const s = new Vector3()
    bollards.forEach((b, i) => {
      m.setMatrixAt(i, matrix.compose(p.set(b.base.x, b.base.y + b.height / 2, b.base.z), q, s.set(b.radius, b.height, b.radius)))
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [bollards])

  if (bollards.length === 0) return null
  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, material, bollards.length]}>
        <cylinderGeometry args={[1, 1, 1, 10]} />
      </instancedMesh>
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        {bollards.map((b, i) => (
          <CylinderCollider key={i} args={[b.height / 2, b.radius]} position={[b.base.x, b.base.y + b.height / 2, b.base.z]} />
        ))}
      </RigidBody>
    </>
  )
}
