import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './HudPanel.css'

/** HUD refresh rate: readable numbers, no React render per frame. */
const POLL_MS = 66

/** Calls `update` at the HUD rate while `enabled`; the latest closure is always used. */
export const usePolling = (update: () => void, enabled: boolean): void => {
  const latest = useRef(update)
  latest.current = update
  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => latest.current(), POLL_MS)
    return () => window.clearInterval(id)
  }, [enabled])
}

interface Props {
  title: string
  /** Small tag next to the title. */
  badge?: string
  startCollapsed?: boolean
  className?: string
  /** Rendered only while expanded, so collapsed panels cost nothing. */
  children: ReactNode
}

/** Dark card with a collapsible title bar. */
export const HudPanel = ({ title, badge, startCollapsed = false, className = '', children }: Props) => {
  const [collapsed, setCollapsed] = useState(startCollapsed)
  return (
    <div className={`hud-panel ${className} ${collapsed ? 'is-collapsed' : ''}`}>
      <button className="hud-panel__header" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed}>
        {title} {badge && <span className="hud-panel__badge">{badge}</span>} {collapsed ? '▸' : '▾'}
      </button>
      {!collapsed && children}
    </div>
  )
}

/**
 * Left column holding the vehicle panels: bottom-left on desktop, top-left on touch (joystick corner).
 * Scrolls when taller than the screen, scrolled to the bottom when shown.
 */
export const HudStack = ({ touch, children }: { touch: boolean; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])
  return (
    <div ref={ref} className={`hud-stack ${touch ? 'is-touch' : ''}`}>
      {children}
    </div>
  )
}
