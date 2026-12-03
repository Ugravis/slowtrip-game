import { create } from 'zustand'
import { inputManager, type PointerMode } from '@/game/input'
import type { VehicleId } from '@/game/vehicle'
import { useDebugStore, type CameraMode } from './debugStore'
import type { InteriorHost } from './interiorStore'

/** driving: in the active vehicle. onFoot: walking in first person (E toggles). */
export type PlayerMode = 'driving' | 'onFoot'
/** Driving view (V): chase camera behind the vehicle, or the driver's seat. */
export type VehicleView = 'chase' | 'cockpit'

/**
 * What the action key (E) does on foot: open or close a vehicle's doorway, turn a fixture on or off
 * inside, or take the wheel from inside.
 */
export type FootTarget =
  | { kind: 'door'; vehicle: InteriorHost; opening: string; open: boolean }
  | { kind: 'switch'; vehicle: InteriorHost; fixture: string; on: boolean }
  | { kind: 'helm'; vehicle: VehicleId }

const sameTarget = (a: FootTarget | null, b: FootTarget | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    a.vehicle === b.vehicle &&
    (a.kind === 'helm' ||
      (a.kind === 'door' && b.kind === 'door' && a.opening === b.opening && a.open === b.open) ||
      (a.kind === 'switch' && b.kind === 'switch' && a.fixture === b.fixture && a.on === b.on)))

interface PlayerState {
  mode: PlayerMode
  vehicleView: VehicleView
  /** Vehicle within reach of the walker (E gets in), null when none or driving. */
  nearby: VehicleId | null
  /** On foot inside this vehicle's or trailer's room (see `InteriorSpec`), null when outside. */
  aboard: InteriorHost | null
  /** What E does on foot, null when nothing in reach. */
  target: FootTarget | null
  setMode: (mode: PlayerMode) => void
  toggleView: () => void
  setNearby: (id: VehicleId | null) => void
  setAboard: (id: InteriorHost | null) => void
  /** Written only when it changes. */
  setTarget: (target: FootTarget | null) => void
}

export const usePlayerStore = create<PlayerState>()((set, get) => ({
  mode: 'driving',
  vehicleView: 'chase',
  nearby: null,
  aboard: null,
  target: null,
  setMode: (mode) => set({ mode, nearby: null, aboard: null, target: null }),
  toggleView: () => set((s) => ({ vehicleView: s.vehicleView === 'chase' ? 'cockpit' : 'chase' })),
  setNearby: (nearby) => set({ nearby }),
  setAboard: (aboard) => set({ aboard, nearby: null }),
  setTarget: (target) => {
    if (!sameTarget(get().target, target)) set({ target })
  },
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
