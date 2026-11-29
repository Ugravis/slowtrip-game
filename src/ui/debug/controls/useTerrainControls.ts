import { button, folder, useControls } from 'leva'
import { randomSeed } from '@/game/core/random'
import type { TerrainConfig } from '@/game/world/terrain'
import { useDebugStore } from '@/state/debugStore'
import { onEdit } from './levaUtils'

type Section = 'biome' | 'plains' | 'mountains' | 'lakes' | 'spawn'

const patchSection = <S extends Section>(section: S, key: keyof TerrainConfig[S]) =>
  onEdit<number>((value) => {
    const { terrain, setTerrain } = useDebugStore.getState()
    setTerrain({ [section]: { ...terrain[section], [key]: value } } as Partial<TerrainConfig>)
  })

const num = <S extends Section>(
  section: S,
  key: keyof TerrainConfig[S] & string,
  min: number,
  max: number,
  step: number,
) => ({
  value: useDebugStore.getState().terrain[section][key] as number,
  min,
  max,
  step,
  onChange: patchSection(section, key),
})

export const useTerrainControls = (): void => {
  const { setTerrain } = useDebugStore.getState()
  const initial = useDebugStore.getState().terrain

  const [, set] = useControls('Terrain', () => ({
    seed: { value: initial.seed, step: 1, onChange: onEdit<number>((seed) => setTerrain({ seed })) },
    'New seed': button(() => set({ seed: randomSeed() })),
    segments: {
      value: initial.segments,
      min: 50,
      max: 400,
      step: 10,
      label: 'resolution',
      onChange: onEdit<number>((segments) => setTerrain({ segments })),
    },
    Biomes: folder(
      {
        biomeScale: { ...num('biome', 'scale', 60, 800, 10), label: 'scale (m)' },
        mountainThreshold: { ...num('biome', 'mountainThreshold', -0.5, 1, 0.05), label: 'mountain thr.' },
        lakeThreshold: { ...num('biome', 'lakeThreshold', -0.5, 1, 0.05), label: 'lake thr.' },
        transition: num('biome', 'transition', 0.05, 0.8, 0.05),
        warp: num('biome', 'warp', 0, 120, 5),
      },
      { collapsed: true },
    ),
    Plains: folder(
      {
        baseHeight: num('plains', 'baseHeight', 0.5, 10, 0.5),
        plainsAmplitude: { ...num('plains', 'amplitude', 0, 15, 0.5), label: 'amplitude' },
        plainsScale: { ...num('plains', 'scale', 15, 300, 5), label: 'scale (m)' },
        plainsOctaves: { ...num('plains', 'octaves', 1, 6, 1), label: 'octaves' },
      },
      { collapsed: true },
    ),
    Mountains: folder(
      {
        mountainHeight: { ...num('mountains', 'height', 10, 200, 5), label: 'height' },
        mountainScale: { ...num('mountains', 'scale', 30, 400, 5), label: 'scale (m)' },
        mountainOctaves: { ...num('mountains', 'octaves', 1, 7, 1), label: 'octaves' },
        snowLine: num('mountains', 'snowLine', 10, 200, 5),
      },
      { collapsed: true },
    ),
    Lakes: folder({ depth: num('lakes', 'depth', 1, 30, 0.5) }, { collapsed: true }),
    Spawn: folder(
      {
        spawnRadius: { ...num('spawn', 'radius', 5, 60, 1), label: 'flat radius' },
        spawnBlend: { ...num('spawn', 'blend', 5, 80, 1), label: 'blend' },
        biomeClearRadius: { ...num('spawn', 'biomeClearRadius', 20, 200, 5), label: 'biome clear' },
      },
      { collapsed: true },
    ),
  }))
}
