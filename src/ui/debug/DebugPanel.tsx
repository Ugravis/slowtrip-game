import { Leva } from 'leva'
import { usePlayerControls } from './controls/usePlayerControls'
import { useRenderControls } from './controls/useRenderControls'
import { useTerrainControls } from './controls/useTerrainControls'

const startCollapsed = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches

/** Dev tools panel, top-right. Folders and the whole panel are collapsible. */
export const DebugPanel = () => {
  useRenderControls()
  usePlayerControls()
  useTerrainControls()

  return <Leva collapsed={startCollapsed} titleBar={{ title: 'Debug', filter: false }} />
}
