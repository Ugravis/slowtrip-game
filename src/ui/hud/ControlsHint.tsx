import { useDebugStore } from '@/state/debugStore'
import './ControlsHint.css'

const HINTS = {
  player: 'Click to look · WASD / ZQSD drive · P handbrake · L lights · R upright · Tab switch vehicle · Esc release',
  fly: 'Click to look · WASD / ZQSD move · Space / E up · C / A down · Shift boost · Esc release',
  map: 'Drag rotate · Right-drag pan · Wheel zoom',
} as const

export const ControlsHint = () => {
  const mode = useDebugStore((s) => s.cameraMode)
  return <div className="controls-hint">{HINTS[mode]}</div>
}
