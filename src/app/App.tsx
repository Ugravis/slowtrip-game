import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { useDebugStore } from '@/state/debugStore'
import { GameCanvas } from '@/scene/GameCanvas'
import { DebugPanel } from '@/ui/debug/DebugPanel'
import { BiomeLegend } from '@/ui/hud/BiomeLegend'
import { ControlsHint } from '@/ui/hud/ControlsHint'
import { TouchControls } from '@/ui/touch/TouchControls'
import { AttitudePanel } from '@/ui/hud/AttitudePanel'
import { HudStack } from '@/ui/hud/HudPanel'
import { SuspensionPanel } from '@/ui/hud/SuspensionPanel'
import { DrivetrainPanel } from '@/ui/hud/DrivetrainPanel'
import { GearboxPanel } from '@/ui/hud/GearboxPanel'
import { TirePressurePanel } from '@/ui/hud/TirePressurePanel'
import { StationBar } from '@/ui/hud/StationBar'
import { VehicleHud } from '@/ui/hud/VehicleHud'

export const App = () => {
  const isTouch = useIsTouchDevice()
  // Orbit controls need the raw touches in map view.
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const map = useDebugStore((s) => s.map)
  return (
    <div className="app">
      <GameCanvas />
      {isTouch ? cameraMode !== 'map' && <TouchControls mode={cameraMode === 'player' ? 'drive' : 'fly'} /> : <ControlsHint />}
      <VehicleHud />
      {map === 'testLab' && cameraMode === 'player' && <StationBar />}
      {cameraMode !== 'map' && (
        <HudStack touch={isTouch}>
          <AttitudePanel touch={isTouch} />
          <SuspensionPanel touch={isTouch} />
          <DrivetrainPanel />
          <GearboxPanel />
          <TirePressurePanel />
        </HudStack>
      )}
      <BiomeLegend />
      <DebugPanel />
    </div>
  )
}
