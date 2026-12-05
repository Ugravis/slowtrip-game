import { create } from 'zustand'
import { DEFAULT_LAB_CONFIG, LAB_KIND_DEFAULTS, clampLabConfig, type LabConfig } from '@/game/world/lab'

interface LabState {
  config: LabConfig
  /** Merges and clamps; a new kind brings its own sizes. */
  setConfig: (patch: Partial<LabConfig>) => void
}

/** Lab track settings, for the session only. */
export const useLabStore = create<LabState>()((set) => ({
  config: DEFAULT_LAB_CONFIG,
  setConfig: (patch) =>
    set((s) => {
      const sizes = patch.kind && patch.kind !== s.config.kind ? LAB_KIND_DEFAULTS[patch.kind] : {}
      return { config: clampLabConfig({ ...s.config, ...sizes, ...patch }) }
    }),
}))
