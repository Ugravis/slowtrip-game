import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { CylinderGeometry, Object3D, type InstancedMesh } from 'three'
import { TRUNK, type Season, type TreeSpot } from '@/game/climate'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import { useClimateStore } from '@/state/climateStore'

const BROADLEAF: Record<Season, string> = { spring: '#8fbf5a', summer: '#4f8a3c', autumn: '#c8742c', winter: '#e8eef2' }
const PINE: Record<Season, string> = { spring: '#3f7048', summer: '#2f5c39', autumn: '#35603d', winter: '#8fae9c' }
/** Bare branches in winter, around the top of the trunk: tilt and heading. */
const BRANCHES = [0, 1, 2, 3].map((i) => ({ tilt: 0.75, heading: (i * Math.PI) / 2 }))

const dummy = new Object3D()

const place = (mesh: InstancedMesh, i: number, x: number, y: number, z: number, scale: number, tilt = 0, heading = 0) => {
  dummy.position.set(x, y, z)
  dummy.rotation.set(tilt, heading, 0, 'YXZ')
  dummy.scale.setScalar(scale)
  dummy.updateMatrix()
  mesh.setMatrixAt(i, dummy.matrix)
}

interface Props {
  spots: TreeSpot[]
  /** Added to every spot. */
  origin?: { x: number; z: number }
  groundAt: (x: number, z: number) => number
}

const ORIGIN = { x: 0, z: 0 }

/** A few low-poly trees with solid trunks; one instanced draw call per part. */
export const Trees = ({ spots, origin = ORIGIN, groundAt }: Props) => {
  const season = useClimateStore((s) => s.season)
  const trunks = useRef<InstancedMesh>(null)
  const crowns = useRef<InstancedMesh>(null)
  const pines = useRef<InstancedMesh>(null)
  const branches = useRef<InstancedMesh>(null)
  const trees = spots.map((s) => {
    const x = origin.x + s.x
    const z = origin.z + s.z
    return { ...s, x, z, y: groundAt(x, z) }
  })
  const broadleaves = trees.filter((t) => t.kind === 'broadleaf')
  const conifers = trees.filter((t) => t.kind === 'pine')

  useLayoutEffect(() => {
    trees.forEach((t, i) => place(trunks.current!, i, t.x, t.y + (TRUNK.height * t.scale) / 2, t.z, t.scale))
    broadleaves.forEach((t, i) => {
      place(crowns.current!, i, t.x, t.y + (TRUNK.height + 1.2) * t.scale, t.z, t.scale)
      BRANCHES.forEach((b, j) =>
        place(branches.current!, i * BRANCHES.length + j, t.x, t.y + TRUNK.height * t.scale, t.z, t.scale, b.tilt, b.heading),
      )
    })
    conifers.forEach((t, i) => place(pines.current!, i, t.x, t.y + (TRUNK.height + 0.8) * t.scale, t.z, t.scale))
    for (const mesh of [trunks, crowns, pines, branches]) {
      mesh.current!.instanceMatrix.needsUpdate = true
      mesh.current!.computeBoundingSphere()
    }
  })

  // Standing on its foot: it tilts out from the trunk.
  const branch = useMemo(() => new CylinderGeometry(0.04, 0.09, 1.6, 5).translate(0, 0.8, 0), [])
  useEffect(() => () => branch.dispose(), [branch])

  const bare = season === 'winter'

  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]}>
        <cylinderGeometry args={[TRUNK.radius * 0.7, TRUNK.radius, TRUNK.height, 7]} />
        <meshLambertMaterial color="#6b4a2f" flatShading />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, broadleaves.length]} visible={!bare}>
        <icosahedronGeometry args={[1.6, 0]} />
        <meshLambertMaterial color={BROADLEAF[season]} flatShading />
      </instancedMesh>
      <instancedMesh ref={branches} args={[branch, undefined, broadleaves.length * BRANCHES.length]} visible={bare}>
        <meshLambertMaterial color="#6b4a2f" flatShading />
      </instancedMesh>
      <instancedMesh ref={pines} args={[undefined, undefined, conifers.length]}>
        <coneGeometry args={[1.4, 3.6, 8]} />
        <meshLambertMaterial color={PINE[season]} flatShading />
      </instancedMesh>
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        {trees.map((t, i) => (
          <CylinderCollider key={i} args={[(TRUNK.height * t.scale) / 2, TRUNK.radius * t.scale]} position={[t.x, t.y + (TRUNK.height * t.scale) / 2, t.z]} />
        ))}
      </RigidBody>
    </>
  )
}
