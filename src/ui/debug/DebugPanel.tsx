import { Leva } from 'leva'
import { useRef } from 'react'
import { useMapControls } from './controls/useMapControls'
import { usePlayerControls } from './controls/usePlayerControls'
import { useRenderControls } from './controls/useRenderControls'
import { useTerrainControls } from './controls/useTerrainControls'
import { useVehicleControls } from './controls/useVehicleControls'
import { useScrollTopOnLoad } from './useScrollTopOnLoad'

const startCollapsed = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches

/** Dev tools panel, top-right. Folders and the whole panel are collapsible. */
export const DebugPanel = () => {
  useMapControls()
  useRenderControls()
  usePlayerControls()
  useVehicleControls()
  useTerrainControls()
  const root = useRef<HTMLDivElement>(null)
  useScrollTopOnLoad(root)

  return (
    <div ref={root} style={{ display: 'contents' }}>
      <Leva collapsed={startCollapsed} titleBar={{ title: 'Debug', filter: false }} />
    </div>
  )
}
