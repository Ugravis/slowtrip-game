import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { FlyCamera } from '@/scene/player/FlyCamera'
import { Terrain } from './Terrain'
import { useTerrain } from './useTerrain'
import { Water } from './Water'

export const World = () => {
  const terrain = useTerrain()
  const { spawn, size } = terrain.map

  return (
    <>
      <Terrain data={terrain} />
      <Water level={terrain.waterLevel} size={size} />
      <HumanSilhouette position={[spawn.x, spawn.y, spawn.z]} />
      <FlyCamera spawn={spawn} />
    </>
  )
}
