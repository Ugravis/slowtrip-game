import { useSyncExternalStore } from 'react'
import { DRAG_CURSOR_EVENT, inputManager } from '@/game/input'
import { usePointerLocked } from '@/hooks/usePointerLocked'
import { useQuickMenuStore } from '@/state/quickMenuStore'
import './QuickMenu.css'

/** Center dot while the scene holds the mouse (the quick menu draws its own cursor). */
export const Crosshair = () => {
  const locked = usePointerLocked()
  const menu = useQuickMenuStore((s) => s.open)
  return locked && !menu ? <div className="crosshair" aria-hidden /> : null
}

const subscribe = (onChange: () => void): (() => void) => {
  document.addEventListener(DRAG_CURSOR_EVENT, onChange)
  return () => document.removeEventListener(DRAG_CURSOR_EVENT, onChange)
}
const dragCursor = () => inputManager.dragCursor

/** Arrow drawn where the cursor was while a drag turns the camera: the mouse is held, the real one hidden. */
export const DragCursor = () => {
  const at = useSyncExternalStore(subscribe, dragCursor, () => null)
  return at ? <CursorArrow at={at} /> : null
}

/** Stand-in for the hidden cursor while a drag holds the mouse, at `at` (client pixels): the scene's, the garage's. */
export const CursorArrow = ({ at, className = '' }: { at: { x: number; y: number }; className?: string }) => (
  <svg className={`drag-cursor ${className}`} style={{ left: at.x, top: at.y }} width="14" height="20" viewBox="0 0 14 20" aria-hidden>
    <path d="M1 1 L1 16 L4.8 12.4 L7.4 18.6 L9.8 17.6 L7.2 11.5 L12.4 11.5 Z" fill="#000" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
)
