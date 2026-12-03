import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { buildTerrainTrimesh } from '@/game/physics/terrainCollider'
import { biomeBands } from '@/game/world/terrain'
import { useDebugStore } from '@/state/debugStore'
import { BIOME_VIEW_MODE, bandsToUniform, createTerrainMaterial } from './terrainMaterial'
import type { TerrainData } from './useTerrain'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

export const Terrain = ({ data }: { data: TerrainData }) => {
  const wireframe = useDebugStore((s) => s.wireframe)
  const biomeView = useDebugStore((s) => s.biomeView)
  const contours = useDebugStore((s) => s.contours)
  const { map, mesh, config } = data

  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    g.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    g.setAttribute('biome', new BufferAttribute(mesh.biome, 1))
    g.computeBoundingSphere()
    return g
  }, [mesh])
  useEffect(() => () => geometry.dispose(), [geometry])

  const { material, uniforms } = useMemo(createTerrainMaterial, [])
  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    material.wireframe = wireframe
    uniforms.uBiomeMode.value = BIOME_VIEW_MODE[biomeView]
    uniforms.uBands.value = bandsToUniform(biomeBands(config))
    uniforms.uContours.value = contours.enabled ? 1 : 0
    uniforms.uContourStep.value = contours.step
  }, [material, uniforms, wireframe, biomeView, contours, config])

  const colliderArgs = useMemo((): [Float32Array, Uint32Array] => {
    const { vertices, indices } = buildTerrainTrimesh(map)
    return [vertices, indices]
  }, [map])

  return (
    <>
      <mesh geometry={geometry} material={material} matrixAutoUpdate={false} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        <TrimeshCollider key={map.indices.length} args={colliderArgs} />
      </RigidBody>
    </>
  )
}
