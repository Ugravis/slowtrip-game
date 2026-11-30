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

/** Keyboard and mouse controls of the current view, stacked under the debug panel. */
export const ControlsHint = () => {
  const t = useT()
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const mode = usePlayerStore((s) => s.mode)
  return <div className="controls-hint">{t(HINTS[cameraMode === 'player' ? mode : cameraMode])}</div>
}
