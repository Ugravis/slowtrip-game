import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import './ControlsHint.css'

const HINTS = {
  driving: 'Hold click to look · WASD / ZQSD drive · E get out · V view · F fly · P handbrake · L lights · R upright · Tab switch vehicle',
  onFoot: 'Click to look · WASD / ZQSD walk · Shift sprint · Space jump · E get in · F fly · Esc release',
  fly: 'Click to look · WASD / ZQSD move · Space up · C / A down · Shift boost · F back · Esc release',
  map: 'Drag rotate · Right-drag pan · Wheel zoom',
} as const

export const ControlsHint = () => {
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const mode = usePlayerStore((s) => s.mode)
  return <div className="controls-hint">{HINTS[cameraMode === 'player' ? mode : cameraMode]}</div>
}
