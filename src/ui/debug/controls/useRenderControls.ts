import { useControls } from 'leva'
import { useDebugStore } from '@/state/debugStore'
import { onEdit } from './levaUtils'

export const useRenderControls = (): void => {
  const { setFlags, wireframe, showColliders, showStats } = useDebugStore.getState()

  useControls('Render', {
    wireframe: { value: wireframe, onChange: onEdit<boolean>((v) => setFlags({ wireframe: v })) },
    colliders: { value: showColliders, onChange: onEdit<boolean>((v) => setFlags({ showColliders: v })) },
    stats: { value: showStats, onChange: onEdit<boolean>((v) => setFlags({ showStats: v })) },
  })
}
