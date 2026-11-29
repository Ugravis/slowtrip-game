import { useCallback, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { sampleHeight } from '@/game/world/terrain'
import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { ChaseCamera } from '@/scene/player/ChaseCamera'
import { FlyCamera } from '@/scene/player/FlyCamera'
import { InputBinding } from '@/scene/player/InputBinding'
import { MapCamera } from '@/scene/player/MapCamera'
import { VehicleFleet } from '@/scene/vehicle/VehicleFleet'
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
  const { map } = terrain
  const { spawn, spawnRadius, size } = map
  const groundAt = useCallback((x: number, z: number) => sampleHeight(map, x, z), [map])
  const independentRef = useRef<Group>(null)
  const solidAxleRef = useRef<Group>(null)
  const chassisRefs = useMemo(() => ({ independent: independentRef, solidAxle: solidAxleRef }), [])

  return (
    <>
      <Terrain data={terrain} />
      {biomeView === 'off' && <Water level={terrain.config.waterLevel} size={size} />}
      <SpawnMarker center={spawn} radius={spawnRadius} />
      <HumanSilhouette position={[spawn.x, spawn.y, spawn.z]} />
      <VehicleFleet spawn={spawn} groundAt={groundAt} chassisRefs={chassisRefs} />
      <InputBinding />
      <ChaseCamera chassisRefs={chassisRefs} groundAt={groundAt} />
      <FlyCamera spawn={spawn} />
      {cameraMode === 'map' && <MapCamera size={size} />}
    </>
  )
}
