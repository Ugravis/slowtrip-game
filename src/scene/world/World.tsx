import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { FlyCamera } from '@/scene/player/FlyCamera'
import { MapCamera } from '@/scene/player/MapCamera'
import { useDebugStore } from '@/state/debugStore'
import { SpawnMarker } from './SpawnMarker'
import { Terrain } from './Terrain'
import { useTerrain } from './useTerrain'
import { Water } from './Water'

export const World = () => {
  const terrain = useTerrain()
  const cameraMode = useDebugStore((s) => s.cameraMode)
  // Water hides lake beds, which the biome overlay needs to show.
  const biomeView = useDebugStore((s) => s.biomeView)
  const { spawn, spawnRadius, size } = terrain.map

  return (
    <>
      <Terrain data={terrain} />
      {biomeView === 'off' && <Water level={terrain.config.waterLevel} size={size} />}
      <SpawnMarker center={spawn} radius={spawnRadius} />
      <HumanSilhouette position={[spawn.x, spawn.y, spawn.z]} />
      <FlyCamera spawn={spawn} />
      {cameraMode === 'map' && <MapCamera size={size} />}
    </>
  )
}
