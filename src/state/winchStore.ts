import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { VEHICLES, VEHICLE_IDS, totalMass, type VehicleId } from '@/game/vehicle'
import { AnchorRegistry, CABLE_LENGTH, Winch, cableSpan, type Anchor, type GroundAt } from '@/game/winch'
import { useDebugStore } from './debugStore'
import { isDriving, usePlayerStore } from './playerStore'
import { useVehicleStore } from './vehicleStore'

/** Every winch anchor of the map. Kept across hot updates, like the zones. */
export const anchorRegistry: AnchorRegistry = import.meta.hot?.data.anchors ?? new AnchorRegistry()
if (import.meta.hot) import.meta.hot.data.anchors = anchorRegistry

/** Each vehicle's winches, in spec order (none on road cars); stepped by its physics loop. Kept across hot updates. */
export const vehicleWinches: Record<VehicleId, Winch[]> =
  import.meta.hot?.data.winches ??
  (Object.fromEntries(
    VEHICLE_IDS.map((id) => {
      const { spec } = VEHICLES[id]
      return [id, (spec.winches ?? []).map((w) => new Winch(w, totalMass(spec)))]
    }),
  ) as Record<VehicleId, Winch[]>)
if (import.meta.hot) import.meta.hot.data.winches = vehicleWinches

export const activeWinches = (): Winch[] => vehicleWinches[useVehicleStore.getState().active]

/** Whether winch `index` is in the selection mask. */
export const isSelected = (selection: number, index: number): boolean => (selection & (1 << index)) !== 0

/** Index of the lowest set bit (0 for an empty mask). */
const lowest = (mask: number): number => (mask ? 31 - Math.clz32(mask & -mask) : 0)

/** The winch being picked for, or the first of the selection. */
export const selectedWinch = (): Winch | undefined => activeWinches()[lowest(useWinchStore.getState().selection)]

/** Bit i set: the active vehicle's winch i is hooked. */
const hookedMask = (): number => activeWinches().reduce((m, w, i) => (w.attached ? m | (1 << i) : m), 0)
const bitCount = (mask: number): number => {
  let n = 0
  for (let m = mask; m; m &= m - 1) n++
  return n
}

/** Ground the cables bend over: set by the scene for the loaded map. */
export const winchGround: { at: GroundAt | null } = { at: null }

/** Anchors `winch`'s cable reaches from its fairlead, over the ground, written into `out`; returns how many. */
export const reachableAnchors = (winch: Winch, out: Anchor[]): number => {
  anchorRegistry.query(winch.fairlead, CABLE_LENGTH, out)
  let n = 0
  for (const a of out) if (cableSpan(winch.fairlead, a, winchGround.at) <= CABLE_LENGTH) out[n++] = a
  out.length = n
  return n
}

interface WinchState {
  /** Picking an anchor for the selected winch (a single, unhooked one): anchors in reach show up. */
  selecting: boolean
  /**
   * Selected winches of the active vehicle, bit i for winch i: the ones Y / H and T act on.
   * Several only among hooked winches; a single unhooked one is picking.
   */
  selection: number
  /** The active vehicle's hooked winches, bit i for winch i. Mirrored from the physics step. */
  hooked: number
  /** T: cancels the picking, unhooks the selection, or opens the menu on the default winch, picking. */
  toggle: () => void
  /** Selects winch `index` alone; unhooked, it goes straight to picking: its anchors show up. */
  select: (index: number) => void
  /**
   * Checkbox: adds winch `index` to the selection or takes it out. Only hooked winches combine;
   * an unhooked one is selected alone. The last selected winch stays selected.
   */
  toggleSelected: (index: number) => void
  /** Selects every hooked winch (two or more). */
  selectHooked: () => void
  /** Tab: next selection (each winch, then all the hooked ones when two or more are). */
  cycle: (step: 1 | -1) => void
  /** Hooks the selected winch to `anchor`. */
  pick: (anchor: Anchor) => void
  close: () => void
}

/** The winch menu shows: picking, or a cable hooked. */
export const winchMenuOpen = (s: Pick<WinchState, 'selecting' | 'hooked'>): boolean => s.selecting || s.hooked !== 0

export const useWinchStore = create<WinchState>()((set, get) => ({
  selecting: false,
  selection: 1,
  hooked: 0,
  toggle: () => {
    const winches = activeWinches()
    if (winches.length === 0) return
    const s = get()
    if (s.selecting) return set({ selecting: false })
    // Closed: open on the default winch, its anchors showing.
    if (!winchMenuOpen(s)) return get().select(0)
    const unhook = winches.filter((w, i) => isSelected(s.selection, i) && w.attached)
    if (unhook.length === 0) return set({ selecting: true })
    for (const w of unhook) w.detach()
    set({ hooked: hookedMask(), selection: 1 << lowest(s.selection) })
  },
  select: (index) => {
    const winches = activeWinches()
    if (index < 0 || index >= winches.length) return
    set({ selection: 1 << index, hooked: hookedMask(), selecting: !winches[index]!.attached })
  },
  toggleSelected: (index) => {
    const winches = activeWinches()
    const s = get()
    const bit = 1 << index
    if (!winches[index]?.attached || s.selecting || (s.selection & ~s.hooked) !== 0) return get().select(index)
    const selection = s.selection ^ bit
    if (selection !== 0) set({ selection })
  },
  selectHooked: () => {
    const hooked = hookedMask()
    if (bitCount(hooked) >= 2) set({ selection: hooked, hooked, selecting: false })
  },
  cycle: (step) => {
    const count = activeWinches().length
    const hooked = hookedMask()
    const options = Array.from({ length: count }, (_, i) => 1 << i)
    if (bitCount(hooked) >= 2) options.push(hooked)
    const at = Math.max(0, options.indexOf(get().selection))
    const next = options[(at + step + options.length) % options.length]!
    if (bitCount(next) > 1) get().selectHooked()
    else get().select(lowest(next))
  },
  pick: (anchor) => {
    const winch = selectedWinch()
    if (!winch || !winch.attach(anchor, winch.fairlead, winchGround.at)) return
    set({ hooked: hookedMask(), selecting: false })
  },
  close: () => set({ selecting: false }),
}))

/** Mirrors the active vehicle's hooked winches into the store, from the physics step: a no-op unless it changed. */
export const publishWinch = (): void => {
  const hooked = hookedMask()
  const s = useWinchStore.getState()
  if (s.hooked === hooked) return
  // A multiple selection keeps only hooked winches; emptied, it falls back to one.
  let selection = s.selection
  if (bitCount(selection) > 1) {
    selection &= hooked
    if (bitCount(selection) < 1) selection = 1 << lowest(s.selection)
  }
  useWinchStore.setState({ hooked, selection })
}

const offAction = inputManager.onAction((action) => {
  if (action === 'toggleWinch' && isDriving()) useWinchStore.getState().toggle()
})
// Menu open on a vehicle with several winches: Tab / Shift+Tab switch winches, not vehicles.
const offIntercept = inputManager.interceptAction((action) => {
  if ((action !== 'switchVehicle' && action !== 'previousVehicle') || !isDriving()) return false
  const s = useWinchStore.getState()
  if (activeWinches().length < 2 || !winchMenuOpen(s)) return false
  s.cycle(action === 'switchVehicle' ? 1 : -1)
  return true
})
// Another vehicle, or out of the seat: the picking ends. A hooked cable stays hooked.
const offVehicle = useVehicleStore.subscribe((s, prev) => {
  if (s.active !== prev.active) useWinchStore.setState({ selecting: false, selection: 1, hooked: hookedMask() })
})
const offPlayer = usePlayerStore.subscribe((s, prev) => {
  if (s.mode !== prev.mode) useWinchStore.getState().close()
})
const offCamera = useDebugStore.subscribe((s, prev) => {
  if (s.cameraMode !== prev.cameraMode) useWinchStore.getState().close()
})
import.meta.hot?.dispose(() => {
  offAction()
  offIntercept()
  offVehicle()
  offPlayer()
  offCamera()
})
