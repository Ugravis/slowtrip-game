import { usePointerLocked } from '@/hooks/usePointerLocked'
import { useQuickMenuStore } from '@/state/quickMenuStore'
import './QuickMenu.css'

/** Center dot while the scene holds the mouse (the quick menu draws its own cursor). */
export const Crosshair = () => {
  const locked = usePointerLocked()
  const menu = useQuickMenuStore((s) => s.open)
  return locked && !menu ? <div className="crosshair" aria-hidden /> : null
}
