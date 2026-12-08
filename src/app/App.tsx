import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { inputManager } from '@/game/input'
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { loadHideAimTip, loadHideWelcome } from '@/state/welcomeStorage'
import { GameCanvas } from '@/scene/GameCanvas'
import { DebugPanel } from '@/ui/debug/DebugPanel'
import { BiomeLegend } from '@/ui/hud/BiomeLegend'
import { ControlsHint } from '@/ui/hud/ControlsHint'
import { Credits } from '@/ui/hud/Credits'
import { TouchControls } from '@/ui/touch/TouchControls'
import { AttitudePanel } from '@/ui/hud/AttitudePanel'
import { HudStack } from '@/ui/hud/HudPanel'
import { DamageToast } from '@/ui/hud/DamageToast'
import { ModeToast } from '@/ui/hud/ModeToast'
import { IgnitionPrompt } from '@/ui/hud/IgnitionPrompt'
import { InteractPrompt } from '@/ui/hud/InteractPrompt'
import { LabPanel } from '@/ui/hud/LabPanel'
import { ZonePrompt } from '@/ui/hud/ZonePrompt'
import { CargoDialog } from '@/ui/hud/CargoDialog'
import { useGarageStore } from '@/state/garageStore'
import { CargoPanel } from '@/ui/hud/CargoPanel'
import { TrailerPanel } from '@/ui/hud/TrailerPanel'
import { DamagePanel } from '@/ui/hud/DamagePanel'
import { FuelPanel } from '@/ui/hud/FuelPanel'
import { WheelsPanel } from '@/ui/hud/WheelsPanel'
import { DrivetrainPanel } from '@/ui/hud/DrivetrainPanel'
import { GearboxPanel } from '@/ui/hud/GearboxPanel'
import { TirePressurePanel } from '@/ui/hud/TirePressurePanel'
import { StationBar } from '@/ui/hud/StationBar'
import { startPlayClock } from '@/state/statsStore'
import { TripHud } from '@/ui/hud/TripHud'
import { VehicleHud } from '@/ui/hud/VehicleHud'
import { TowBarPanel } from '@/ui/hud/TowBarPanel'
import { WinchPanel } from '@/ui/hud/WinchPanel'
import { AimTip } from '@/ui/welcome/AimTip'
import { WelcomePopup } from '@/ui/welcome/WelcomePopup'
import { Crosshair, DragCursor } from '@/ui/quick/Crosshair'
import { QuickMenu } from '@/ui/quick/QuickMenu'
import { PauseMenu } from '@/ui/pause/PauseMenu'
import '@/styles/global.css'
import { vehicleSpecs } from '@/state/liveSpecs'

/** The garage window and its showroom canvas: fetched on the first visit, mounted only while open. */
const GarageWindow = lazy(() => import('@/ui/garage/GarageWindow'))

export const App = () => {
  const isTouch = useIsTouchDevice()
  const [welcome, setWelcome] = useState(() => !loadHideWelcome())
  // Then the aim mode tip (desktop), unless hidden too.
  const [aimTip, setAimTip] = useState(() => !loadHideAimTip())
  const showAimTip = aimTip && !isTouch
  useEffect(() => startPlayClock(), [])
  // The dialogs need the cursor: the first key press must not take the mouse meanwhile.
  useEffect(() => {
    inputManager.lockBlocked = welcome || showAimTip
  }, [welcome, showAimTip])
  // Closing it is a click: the scene takes the mouse right away, unless the tip comes next.
  const closeWelcome = useCallback(() => {
    setWelcome(false)
    if (!isTouch && !showAimTip) inputManager.lockPointer?.()
  }, [isTouch, showAimTip])
  const closeAimTip = useCallback((aim: boolean) => {
    setAimTip(false)
    inputManager.lockBlocked = false
    if (aim) inputManager.lockPointer?.()
  }, [])
  // Orbit controls need the raw touches in map view.
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const map = useDebugStore((s) => s.map)
  const onFoot = usePlayerStore((s) => s.mode === 'onFoot')
  // Tracks: no driveline options to pick, no tires to inflate.
  const tracked = useVehicleStore((s) => vehicleSpecs[s.active].kind === 'tracked')
  const walking = onFoot && cameraMode === 'player'
  const flying = onFoot && cameraMode === 'fly'
  // The garage window takes the whole screen: no HUD under it.
  const inGarage = useGarageStore((s) => s.phase !== 'closed')
  const driving = !onFoot && cameraMode === 'player' && !inGarage
  return (
    <div className="app">
      <GameCanvas />
      {isTouch && cameraMode !== 'map' && !inGarage && <TouchControls mode={driving ? 'drive' : walking ? 'walk' : 'fly'} />}
      {(walking || flying) && <InteractPrompt touch={isTouch} />}
      {driving && <ZonePrompt touch={isTouch} />}
      {driving && <CargoDialog />}
      {driving && <IgnitionPrompt />}
      {driving && <DamageToast />}
      {driving && <ModeToast />}
      {driving && (
        <div className={`tool-panels ${isTouch ? 'tool-panels--touch' : ''}`}>
          <WinchPanel touch={isTouch} />
          <TowBarPanel touch={isTouch} />
        </div>
      )}
      {!onFoot && !inGarage && (
        <div className={`vehicle-hud-row ${isTouch ? 'vehicle-hud-row--touch' : ''}`}>
          <VehicleHud touch={isTouch} />
          <TripHud />
        </div>
      )}
      {map === 'testLab' && driving && <StationBar />}
      {map === 'lab' && driving && <LabPanel />}
      {cameraMode !== 'map' && !onFoot && !inGarage && (
        <HudStack touch={isTouch}>
          <AttitudePanel touch={isTouch} />
          <WheelsPanel touch={isTouch} />
          {!tracked && <DrivetrainPanel />}
          <GearboxPanel />
          {!tracked && <TirePressurePanel />}
          <FuelPanel />
          <DamagePanel />
          <CargoPanel />
          <TrailerPanel touch={isTouch} />
        </HudStack>
      )}
      <BiomeLegend />
      <DebugPanel>
        {!isTouch && <ControlsHint />}
        <Credits />
      </DebugPanel>
      {!isTouch && !inGarage && <Crosshair />}
      {!isTouch && <DragCursor />}
      <QuickMenu touch={isTouch} />
      {inGarage && (
        <Suspense fallback={<div className="garage-loading" />}>
          <GarageWindow touch={isTouch} />
        </Suspense>
      )}
      <PauseMenu touch={isTouch} button={isTouch && !inGarage && !welcome} />
      {welcome && <WelcomePopup touch={isTouch} onClose={closeWelcome} />}
      {!welcome && showAimTip && <AimTip onClose={closeAimTip} />}
    </div>
  )
}
