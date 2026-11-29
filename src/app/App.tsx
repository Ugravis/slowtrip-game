import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { GameCanvas } from '@/scene/GameCanvas'
import { DebugPanel } from '@/ui/debug/DebugPanel'
import { ControlsHint } from '@/ui/hud/ControlsHint'
import { TouchControls } from '@/ui/touch/TouchControls'

export const App = () => {
  const isTouch = useIsTouchDevice()
  return (
    <div className="app">
      <GameCanvas />
      {isTouch ? <TouchControls /> : <ControlsHint />}
      <DebugPanel />
    </div>
  )
}
