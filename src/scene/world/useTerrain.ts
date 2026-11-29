import { useMemo } from 'react'
import {
  buildTerrainMesh,
  generateHeightmap,
  type Heightmap,
  type TerrainConfig,
  type TerrainMeshData,
} from '@/game/world/terrain'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { FLEET_SPAWN } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'

export interface TerrainData {
  map: Heightmap
  mesh: TerrainMeshData
  config: TerrainConfig
}

/** Generates terrain from the debug config; debounced so slider drags stay smooth. */
export const useTerrain = (): TerrainData => {
  const config = useDebouncedValue(useDebugStore((s) => s.terrain), 120)
  return useMemo(() => {
    // The flat area always holds the whole parking zone, whatever the slider says.
    const radius = Math.max(config.spawn.radius, Math.ceil(FLEET_SPAWN.radius))
    const map = generateHeightmap({ ...config, spawn: { ...config.spawn, radius } })
    return { map, mesh: buildTerrainMesh(map, config), config }
  }, [config])
}
