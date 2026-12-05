import { Leva } from 'leva'
import { useRef, type ReactNode } from 'react'
import { useLanguageControls } from './controls/useLanguageControls'
import { usePlayerControls } from './controls/usePlayerControls'
import { useRenderControls } from './controls/useRenderControls'
import { useTerrainControls } from './controls/useTerrainControls'
import { useVehicleControls } from './controls/useVehicleControls'
import { QuickPanel } from './QuickPanel'
import { useScrollTopOnLoad } from './useScrollTopOnLoad'
import './DebugPanel.css'

/** Title always white (leva dims it until hovered); no dragging: the panel sits in the column. */
const TITLE_BAR = { title: <span className="debug-column__title">Dev panel</span>, filter: false, drag: false }

/**
 * Dev tools panel, top-right, folded at start: the map and camera switches above it, `children` stacked under it, all at
 * the same width. Folders and the whole panel are collapsible.
 */
export const DebugPanel = ({ children }: { children?: ReactNode }) => {
  useLanguageControls()
  useRenderControls()
  usePlayerControls()
  useVehicleControls()
  useTerrainControls()
  const root = useRef<HTMLDivElement>(null)
  useScrollTopOnLoad(root)

  return (
    <div ref={root} className="debug-column">
      <QuickPanel />
      <div className="debug-column__panel">
        <Leva fill collapsed titleBar={TITLE_BAR} />
      </div>
      {children}
    </div>
  )
}
