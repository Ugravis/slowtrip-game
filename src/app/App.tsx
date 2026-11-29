import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { useDebugStore } from '@/state/debugStore'
import { GameCanvas } from '@/scene/GameCanvas'
import { DebugPanel } from '@/ui/debug/DebugPanel'
import { BiomeLegend } from '@/ui/hud/BiomeLegend'
import { ControlsHint } from '@/ui/hud/ControlsHint'
import { TouchControls } from '@/ui/touch/TouchControls'

export const App = () => {
  const isTouch = useIsTouchDevice()
  // Orbit controls need the raw touches in map view.
  const isPlayerView = useDebugStore((s) => s.cameraMode === 'player')
  return (
    <div className="app">
      <GameCanvas />
      {isTouch ? isPlayerView && <TouchControls /> : <ControlsHint />}
      <BiomeLegend />
      <DebugPanel />
    </div>
  )
}
