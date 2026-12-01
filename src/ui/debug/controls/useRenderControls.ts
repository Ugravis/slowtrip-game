import { folder, useControls } from 'leva'
import { useEffect } from 'react'
import { useDebugStore, type BiomeView, type CameraMode } from '@/state/debugStore'
import { segmented } from '../plugins/segmented'
import { onEdit } from './levaUtils'

const BIOME_VIEWS: BiomeView[] = ['off', 'gradient', 'solid']

export const useRenderControls = (): void => {
  const s = useDebugStore.getState()

  const [, set] = useControls('Render', () => ({
    camera: segmented({
      selected: s.cameraMode,
      options: ['player', 'fly', 'map'] satisfies CameraMode[],
      onChange: onEdit<CameraMode>((mode) => s.setCameraMode(mode)),
    }),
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

  // F switches the camera outside the panel: keep the segment in step.
  useEffect(
    () =>
      useDebugStore.subscribe((state, prev) => {
        if (state.cameraMode !== prev.cameraMode) set({ camera: state.cameraMode })
      }),
    [set],
  )
}
