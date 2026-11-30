import { create } from 'zustand'
import { inputManager, type PointerMode } from '@/game/input'
import type { VehicleId } from '@/game/vehicle'
import { useDebugStore, type CameraMode } from './debugStore'

/** driving: in the active vehicle. onFoot: walking in first person (E toggles). */
export type PlayerMode = 'driving' | 'onFoot'
/** Driving view (V): chase camera behind the vehicle, or the driver's seat. */
export type VehicleView = 'chase' | 'cockpit'

interface PlayerState {
  mode: PlayerMode
  vehicleView: VehicleView
  /** Vehicle within reach of the walker (E gets in), null when none or driving. */
  nearby: VehicleId | null
  setMode: (mode: PlayerMode) => void
  toggleView: () => void
  setNearby: (id: VehicleId | null) => void
}

export const usePlayerStore = create<PlayerState>()((set) => ({
  mode: 'driving',
  vehicleView: 'chase',
  nearby: null,
  setMode: (mode) => set({ mode, nearby: null }),
  toggleView: () => set((s) => ({ vehicleView: s.vehicleView === 'chase' ? 'cockpit' : 'chase' })),
  setNearby: (nearby) => set({ nearby }),
}))

/** Mouse behavior per view: the cursor stays free while driving so the HUD panels stay clickable. */
export const pointerModeOf = (cameraMode: CameraMode, mode: PlayerMode): PointerMode =>
  cameraMode === 'map' ? 'none' : cameraMode === 'fly' || mode === 'onFoot' ? 'lock' : 'drag'

export const currentPointerMode = (): PointerMode =>
  pointerModeOf(useDebugStore.getState().cameraMode, usePlayerStore.getState().mode)

/** Whether the player is in the driver's seat with its camera on: vehicle keys apply. */
export const isDriving = (): boolean =>
  usePlayerStore.getState().mode === 'driving' && useDebugStore.getState().cameraMode === 'player'

const offAction = inputManager.onAction((action) => {
  if (action === 'toggleFly') {
    const { cameraMode, setCameraMode } = useDebugStore.getState()
    setCameraMode(cameraMode === 'fly' ? 'player' : 'fly')
  } else if (action === 'toggleView' && isDriving()) {
    usePlayerStore.getState().toggleView()
  }
})
// A hot update registers a fresh listener: drop this one, or F and V would toggle twice.
import.meta.hot?.dispose(offAction)
