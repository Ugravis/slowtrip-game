import { create } from 'zustand'
import { nextView, type VehicleView } from '@/game/camera/vehicleView'
import { inputManager } from '@/game/input'
import type { VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from './debugStore'
import { isGarageOpen } from './garageStore'
import type { InteriorHost } from './interiorStore'

export type { VehicleView }

/** driving: in the active vehicle. onFoot: walking in first person (E toggles), or flying (the fly camera is the walker). */
export type PlayerMode = 'driving' | 'onFoot'

/** An item held in front of the camera on foot or flying; only the hand lamp so far. */
export type HeldItem = 'lamp'

/**
 * What the action key (E) does on foot: open or close a vehicle's doorway or one of its body doors (a cab
 * door, a tailgate), turn a fixture on or off inside, or take the wheel from inside.
 */
export type FootTarget =
  | { kind: 'door'; vehicle: InteriorHost; opening: string; open: boolean }
  | { kind: 'switch'; vehicle: InteriorHost; fixture: string; on: boolean }
  | { kind: 'fixture'; vehicle: InteriorHost; door: string; open: boolean }
  | { kind: 'convert'; vehicle: InteriorHost; night: boolean }
  | { kind: 'helm'; vehicle: VehicleUnitId }
  | { kind: 'bodyDoor'; vehicle: VehicleUnitId; door: string; open: boolean }

const sameTarget = (a: FootTarget | null, b: FootTarget | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    a.vehicle === b.vehicle &&
    (a.kind === 'helm' ||
      (a.kind === 'door' && b.kind === 'door' && a.opening === b.opening && a.open === b.open) ||
      (a.kind === 'switch' && b.kind === 'switch' && a.fixture === b.fixture && a.on === b.on) ||
      (a.kind === 'fixture' && b.kind === 'fixture' && a.door === b.door && a.open === b.open) ||
      (a.kind === 'bodyDoor' && b.kind === 'bodyDoor' && a.door === b.door && a.open === b.open) ||
      (a.kind === 'convert' && b.kind === 'convert' && a.night === b.night)))

interface PlayerState {
  mode: PlayerMode
  vehicleView: VehicleView
  /** Vehicle within reach of the walker (E gets in), null when none or driving. */
  nearby: VehicleUnitId | null
  /** On foot inside this vehicle's or trailer's room (see `InteriorSpec`), null when outside. */
  aboard: InteriorHost | null
  /** What E does on foot, null when nothing in reach. */
  target: FootTarget | null
  /** Crouched on foot (C): lower eye, slower walk. Getting in or taking off stands up. */
  crouched: boolean
  /** Item in hand (L toggles the lamp), on foot or flying only: put away as soon as the player is neither. */
  held: HeldItem | null
  setMode: (mode: PlayerMode) => void
  setView: (view: VehicleView) => void
  /** Next driving view; `rear`: the rear view is offered (see `rearViewOffered` in `vehicleViews`). */
  toggleView: (rear: boolean) => void
  setNearby: (id: VehicleUnitId | null) => void
  setAboard: (id: InteriorHost | null) => void
  /** Written only when it changes. */
  setTarget: (target: FootTarget | null) => void
  setCrouched: (crouched: boolean) => void
  /** Takes the item in hand, or puts it away if it already is. */
  toggleHeld: (item: HeldItem) => void
}

export const usePlayerStore = create<PlayerState>()((set, get) => ({
  mode: 'driving',
  vehicleView: 'chase',
  nearby: null,
  aboard: null,
  target: null,
  crouched: false,
  held: null,
  setMode: (mode) => set({ mode, nearby: null, aboard: null, target: null, crouched: false }),
  setView: (vehicleView) => set({ vehicleView }),
  toggleView: (rear) => set((s) => ({ vehicleView: nextView(s.vehicleView, rear) })),
  setNearby: (nearby) => set({ nearby }),
  setAboard: (aboard) => set({ aboard, nearby: null }),
  setTarget: (target) => {
    if (!sameTarget(get().target, target)) set({ target })
  },
  setCrouched: (crouched) => set({ crouched }),
  toggleHeld: (item) => set((s) => ({ held: s.held === item ? null : item })),
}))

/** Walker on the ground (false mid-jump or falling), written each frame on foot (see `Walker`): held items stop swinging in the air. */
export const walkerMotion = { grounded: true }

/** Where the next flight starts: the walker's eyes, written when the fly view is taken (see `Walker`). */
export const flyStart = { position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }

/** Whether the player is in the driver's seat with its camera on, out of the garage: vehicle keys apply. */
export const isDriving = (): boolean =>
  usePlayerStore.getState().mode === 'driving' && useDebugStore.getState().cameraMode === 'player' && !isGarageOpen()

/** Whether the player is walking or flying, out of the map view and the garage: held items apply. */
export const isAfoot = (): boolean => {
  const { cameraMode } = useDebugStore.getState()
  if (cameraMode === 'map' || isGarageOpen()) return false
  return cameraMode === 'fly' || usePlayerStore.getState().mode === 'onFoot'
}

const offAction = inputManager.onAction((action) => {
  if (action === 'toggleFly') {
    const { cameraMode, setCameraMode } = useDebugStore.getState()
    setCameraMode(cameraMode === 'fly' ? 'player' : 'fly')
  }
  // L lights the vehicle from the driver's seat (see `vehicleStore`), the hand lamp otherwise.
  else if (action === 'toggleLights' && isAfoot()) {
    watchAfoot()
    usePlayerStore.getState().toggleHeld('lamp')
  }
})
// A hot update registers a fresh listener: drop this one, or F would toggle twice.
import.meta.hot?.dispose(offAction)

/** Puts the item in hand away once the player neither walks nor flies (in a vehicle, map view): not back on getting out. */
const putAwayUnlessAfoot = (): void => {
  if (!usePlayerStore.getState().held) return
  const { cameraMode } = useDebugStore.getState()
  if (cameraMode === 'fly' || (cameraMode === 'player' && usePlayerStore.getState().mode === 'onFoot')) return
  usePlayerStore.setState({ held: null })
}
/**
 * Watches the stores from the first item taken, not at load: the debug store imports this module (through the vehicle
 * store), so may not exist yet while it runs.
 */
const offStores: (() => void)[] = []
const watchAfoot = (): void => {
  if (offStores.length === 0) offStores.push(usePlayerStore.subscribe(putAwayUnlessAfoot), useDebugStore.subscribe(putAwayUnlessAfoot))
}
import.meta.hot?.dispose(() => offStores.forEach((off) => off()))
