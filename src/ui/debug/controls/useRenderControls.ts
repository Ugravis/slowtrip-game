import { folder, useControls } from 'leva'
import { useDebugStore, type BiomeView, type BodyModelView } from '@/state/debugStore'
import { onEdit } from './levaUtils'

const BIOME_VIEWS: BiomeView[] = ['off', 'gradient', 'solid']
const BODY_MODEL_VIEWS: BodyModelView[] = ['shown', 'ghost', 'hidden']

export const useRenderControls = (): void => {
  const s = useDebugStore.getState()

  useControls('Render', () => ({
    'biome view': {
      value: s.biomeView,
      options: BIOME_VIEWS,
      onChange: onEdit<BiomeView>((v) => s.setBiomeView(v)),
    },
    contours: {
      value: s.contours.enabled,
      onChange: onEdit<boolean>((enabled) => s.setContours({ enabled })),
    },
    'contour step': {
      value: s.contours.step,
      min: 1,
      max: 25,
      step: 1,
      onChange: onEdit<number>((step) => s.setContours({ step })),
    },
    wireframe: { value: s.wireframe, onChange: onEdit<boolean>((v) => s.setFlags({ wireframe: v })) },
    colliders: { value: s.showColliders, onChange: onEdit<boolean>((v) => s.setFlags({ showColliders: v })) },
    'anchor candidates': {
      value: s.showAnchorCandidates,
      hint: 'Winch anchor candidates. Green: kept. Orange: dropped, bigger prop nearby. Red: too small.',
      onChange: onEdit<boolean>((v) => s.setFlags({ showAnchorCandidates: v })),
    },
    'interaction points': {
      value: s.showInteractionPoints,
      hint: 'A white dot on every interaction: doors, switches, helms, vehicle doors, fuel, repair and cargo zones.',
      onChange: onEdit<boolean>((v) => s.setFlags({ showInteractionPoints: v })),
    },
    'body model': {
      value: s.bodyModel,
      options: BODY_MODEL_VIEWS,
      hint: 'Drawn vehicles (prod): see-through or hidden, to look at the kit parts under the body.',
      onChange: onEdit<BodyModelView>((v) => s.setFlags({ bodyModel: v })),
    },
    'sky reflection': {
      value: s.skyReflection,
      hint: 'Drawn vehicles: the sky gradient their gloss and metal reflect (no env map, a few shader operations). Off takes it out of their shader, to compare.',
      onChange: onEdit<boolean>((v) => s.setFlags({ skyReflection: v })),
    },
    stats: { value: s.showStats, onChange: onEdit<boolean>((v) => s.setFlags({ showStats: v })) },
    Fog: folder(
      {
        fog: { value: s.fog.enabled, label: 'enabled', onChange: onEdit<boolean>((enabled) => s.setFog({ enabled })) },
        // Displayed per kilometer: leva only shows 2 decimals.
        density: {
          value: s.fog.density * 1000,
          min: 0,
          max: 15,
          step: 0.25,
          label: 'density ‰',
          onChange: onEdit<number>((v) => s.setFog({ density: v / 1000 })),
        },
      },
      { collapsed: true },
    ),
  }))
}
