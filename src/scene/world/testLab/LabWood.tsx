import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type InstancedMesh } from 'three'
import { woodRotation, type LabWood as Wood } from '@/game/world/testLab'
import { useDebugStore } from '@/state/debugStore'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

const BARK = ['#5a4330', '#6b5038', '#4a3a2c', '#776048'].map((c) => new Color(c))
const STUMP = new Color('#8a6a48')

/** Branches, logs and stumps: one instanced cylinder mesh, one static cylinder collider each. */
export const LabWood = ({ wood }: { wood: Wood[] }) => {
  const mesh = useRef<InstancedMesh>(null)
  const wireframe = useDebugStore((s) => s.wireframe)
  const poses = useMemo(
    () =>
      wood.map((w) => {
        const q = woodRotation(w)
        return { position: [w.center.x, w.center.y, w.center.z] as [number, number, number], quaternion: [q.x, q.y, q.z, q.w] as [number, number, number, number] }
      }),
    [wood],
  )

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const matrix = new Matrix4()
    const q = new Quaternion()
    const p = new Vector3()
    const s = new Vector3()
    wood.forEach((w, i) => {
      const pose = poses[i]!
      matrix.compose(p.fromArray(pose.position), q.fromArray(pose.quaternion), s.set(w.radius, w.length, w.radius))
      m.setMatrixAt(i, matrix)
      m.setColorAt(i, w.upright ? STUMP : BARK[i % BARK.length]!)
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [wood, poses])

  const material = useMemo(() => new MeshStandardMaterial({ roughness: 1, flatShading: true }), [])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => {
    material.wireframe = wireframe
  }, [material, wireframe])

  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, material, wood.length]}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
      </instancedMesh>
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        {wood.map((w, i) => (
          <CylinderCollider key={i} args={[w.length / 2, w.radius]} position={poses[i]!.position} quaternion={poses[i]!.quaternion} />
        ))}
      </RigidBody>
    </>
  )
}
