import { create } from 'zustand'
import { randomSeed } from '@/game/core/random'
import { DEFAULT_FLY_SETTINGS, type FlySettings } from '@/game/player'
import { DEFAULT_TERRAIN_CONFIG, type TerrainConfig } from '@/game/world/terrain'

/** Dev-tool settings shared between the debug panel and the scene. */
interface DebugState {
  terrain: TerrainConfig
  fly: FlySettings
  wireframe: boolean
  showColliders: boolean
  showStats: boolean
  /** Incremented to request a camera reset at the spawn point. */
  respawnToken: number
  setTerrain: (patch: Partial<TerrainConfig>) => void
  setFly: (patch: Partial<FlySettings>) => void
  setFlags: (patch: Partial<Pick<DebugState, 'wireframe' | 'showColliders' | 'showStats'>>) => void
  requestRespawn: () => void
}

export const useDebugStore = create<DebugState>()((set) => ({
  terrain: { ...DEFAULT_TERRAIN_CONFIG, seed: randomSeed() },
  fly: DEFAULT_FLY_SETTINGS,
  wireframe: false,
  showColliders: false,
  showStats: true,
  respawnToken: 0,
  setTerrain: (patch) => set((s) => ({ terrain: { ...s.terrain, ...patch } })),
  setFly: (patch) => set((s) => ({ fly: { ...s.fly, ...patch } })),
  setFlags: (patch) => set(patch),
  requestRespawn: () => set((s) => ({ respawnToken: s.respawnToken + 1 })),
}))
