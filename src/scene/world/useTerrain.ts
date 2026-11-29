import { useMemo } from 'react'
import {
  buildTerrainMesh,
  generateHeightmap,
  type Heightmap,
  type TerrainConfig,
  type TerrainMeshData,
} from '@/game/world/terrain'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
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
    const map = generateHeightmap(config)
    return { map, mesh: buildTerrainMesh(map, config), config }
  }, [config])
}
