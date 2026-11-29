import { HeightfieldCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { toRapierHeights } from '@/game/physics/heightfield'
import { useDebugStore } from '@/state/debugStore'
import type { TerrainData } from './useTerrain'

export const Terrain = ({ data }: { data: TerrainData }) => {
  const wireframe = useDebugStore((s) => s.wireframe)
  const { map, mesh } = data

  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    g.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    g.computeBoundingSphere()
    return g
  }, [mesh])
  useEffect(() => () => geometry.dispose(), [geometry])

  const colliderArgs = useMemo(
    () =>
      [
        map.segments,
        map.segments,
        Array.from(toRapierHeights(map)),
        { x: map.size, y: 1, z: map.size },
      ] as [number, number, number[], { x: number; y: number; z: number }],
    [map],
  )

  return (
    <>
      <mesh geometry={geometry} matrixAutoUpdate={false}>
        <meshLambertMaterial vertexColors flatShading wireframe={wireframe} />
      </mesh>
      <RigidBody type="fixed" colliders={false}>
        <HeightfieldCollider key={map.segments} args={colliderArgs} />
      </RigidBody>
    </>
  )
}
