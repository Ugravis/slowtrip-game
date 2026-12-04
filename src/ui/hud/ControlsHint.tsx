import { useState } from 'react'
import { useT } from '@/i18n'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import './ControlsHint.css'

const HINTS = {
  driving: 'controls.driving',
  onFoot: 'controls.onFoot',
  fly: 'controls.fly',
  map: 'controls.map',
} as const

/** Keyboard and mouse controls of the current view, at the bottom of the debug column; folded at start, Esc reminder always shown. */
export const ControlsHint = () => {
  const t = useT()
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const mode = usePlayerStore((s) => s.mode)
  const [open, setOpen] = useState(false)
  return (
    <div className={`controls-hint ${open ? 'is-open' : ''}`}>
      <button type="button" className="controls-hint__header" aria-expanded={open} onPointerDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        <span className="controls-hint__title">
          {open ? '▾' : '▸'} {t('controls.title')}
        </span>
        <span className="controls-hint__esc">{t('controls.escHint')}</span>
      </button>
      {open && <div className="controls-hint__body">{t(HINTS[cameraMode === 'player' ? mode : cameraMode])}</div>}
    </div>
  )
}
