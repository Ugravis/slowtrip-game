import { useCallback, useState } from 'react'
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { loadHideWelcome } from '@/state/welcomeStorage'
import { GameCanvas } from '@/scene/GameCanvas'
import { DebugPanel } from '@/ui/debug/DebugPanel'
import { BiomeLegend } from '@/ui/hud/BiomeLegend'
import { ControlsHint } from '@/ui/hud/ControlsHint'
import { TouchControls } from '@/ui/touch/TouchControls'
import { AttitudePanel } from '@/ui/hud/AttitudePanel'
import { HudStack } from '@/ui/hud/HudPanel'
import { DamageToast } from '@/ui/hud/DamageToast'
import { IgnitionPrompt } from '@/ui/hud/IgnitionPrompt'
import { InteractPrompt } from '@/ui/hud/InteractPrompt'
import { LabPanel } from '@/ui/hud/LabPanel'
import { ZonePrompt } from '@/ui/hud/ZonePrompt'
import { CargoDialog } from '@/ui/hud/CargoDialog'
import { CargoPanel } from '@/ui/hud/CargoPanel'
import { TrailerPanel } from '@/ui/hud/TrailerPanel'
import { DamagePanel } from '@/ui/hud/DamagePanel'
import { FuelPanel } from '@/ui/hud/FuelPanel'
import { WheelsPanel } from '@/ui/hud/WheelsPanel'
import { DrivetrainPanel } from '@/ui/hud/DrivetrainPanel'
import { GearboxPanel } from '@/ui/hud/GearboxPanel'
import { TirePressurePanel } from '@/ui/hud/TirePressurePanel'
import { StationBar } from '@/ui/hud/StationBar'
import { VehicleHud } from '@/ui/hud/VehicleHud'
import { WinchPanel } from '@/ui/hud/WinchPanel'
import { WelcomePopup } from '@/ui/welcome/WelcomePopup'
import '@/styles/global.css'

export const App = () => {
  const isTouch = useIsTouchDevice()
  const [welcome, setWelcome] = useState(() => !loadHideWelcome())
  const closeWelcome = useCallback(() => setWelcome(false), [])
  // Orbit controls need the raw touches in map view.
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const map = useDebugStore((s) => s.map)
  const onFoot = usePlayerStore((s) => s.mode === 'onFoot')
  const walking = onFoot && cameraMode === 'player'
  const driving = !onFoot && cameraMode === 'player'
  return (
    <div className="app">
      <GameCanvas />
      {isTouch && cameraMode !== 'map' && <TouchControls mode={driving ? 'drive' : walking ? 'walk' : 'fly'} />}
      {walking && <InteractPrompt touch={isTouch} />}
      {driving && <ZonePrompt touch={isTouch} />}
      {driving && <CargoDialog />}
      {driving && <IgnitionPrompt />}
      {driving && <DamageToast />}
      {driving && <WinchPanel touch={isTouch} />}
      {!onFoot && <VehicleHud touch={isTouch} />}
      {map === 'testLab' && driving && <StationBar />}
      {map === 'lab' && driving && <LabPanel />}
      {cameraMode !== 'map' && !onFoot && (
        <HudStack touch={isTouch}>
          <AttitudePanel touch={isTouch} />
          <WheelsPanel touch={isTouch} />
          <DrivetrainPanel />
          <GearboxPanel />
          <TirePressurePanel />
          <FuelPanel />
          <DamagePanel />
          <CargoPanel />
          <TrailerPanel touch={isTouch} />
        </HudStack>
      )}
      <BiomeLegend />
      <DebugPanel>{!isTouch && <ControlsHint />}</DebugPanel>
      {welcome && <WelcomePopup touch={isTouch} onClose={closeWelcome} />}
    </div>
  )
}
