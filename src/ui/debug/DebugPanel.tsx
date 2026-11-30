import { Leva } from 'leva'
import { useRef, type ReactNode } from 'react'
import { useLanguageControls } from './controls/useLanguageControls'
import { useMapControls } from './controls/useMapControls'
import { usePlayerControls } from './controls/usePlayerControls'
import { useRenderControls } from './controls/useRenderControls'
import { useTerrainControls } from './controls/useTerrainControls'
import { useVehicleControls } from './controls/useVehicleControls'
import { useScrollTopOnLoad } from './useScrollTopOnLoad'
import './DebugPanel.css'

const startCollapsed = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches

/** Title always white (leva dims it until hovered); no dragging: the panel sits in the column. */
const TITLE_BAR = { title: <span className="debug-column__title">Debug</span>, filter: false, drag: false }

/** Dev tools panel, top-right, with `children` stacked under it at the same width. Folders and the whole panel are collapsible. */
export const DebugPanel = ({ children }: { children?: ReactNode }) => {
  useMapControls()
  useLanguageControls()
  useRenderControls()
  usePlayerControls()
  useVehicleControls()
  useTerrainControls()
  const root = useRef<HTMLDivElement>(null)
  useScrollTopOnLoad(root)

  return (
    <div ref={root} className="debug-column">
      <div className="debug-column__panel">
        <Leva fill collapsed={startCollapsed} titleBar={TITLE_BAR} />
      </div>
      {children}
    </div>
  )
}
