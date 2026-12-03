import type { RigidBody } from '@dimforge/rapier3d-compat'
import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { TRAILERS, TRAILER_IDS, type TrailerId } from '@/game/trailer'
import { VEHICLES, VEHICLE_IDS, totalMass, type VehicleId } from '@/game/vehicle'
import { AnchorRegistry, CABLE_LENGTH, Winch, cableSpan, nearestChoices, towAnchor, type Anchor, type GroundAt, type TowPull } from '@/game/winch'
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

/** Winches built into trailers (a carrier's, pulling vehicles up its deck); stepped by the trailer. Kept across hot updates. */
export const trailerWinches: Record<TrailerId, Winch[]> =
  import.meta.hot?.data.trailerWinches ??
  (Object.fromEntries(TRAILER_IDS.map((id) => [id, (TRAILERS[id].spec.winches ?? []).map((w) => new Winch(w, TRAILERS[id].spec.mass))])) as Record<
    TrailerId,
    Winch[]
  >)
if (import.meta.hot) import.meta.hot.data.trailerWinches = trailerWinches

/** What carries a winch: a vehicle, or a trailer. */
export type WinchOwner = VehicleId | TrailerId

/** The trailer coupled to a vehicle: set by the trailer store (which imports this one). */
export const winchTowing: { trailerOf: (vehicle: VehicleId) => TrailerId | null } = { trailerOf: () => null }

/** Each vehicle's tow points as anchors, their positions following the chassis. Kept across hot updates: hooked winches hold them. */
export const vehicleTowPoints: Record<VehicleId, Anchor[]> =
  import.meta.hot?.data.towPoints ??
  (Object.fromEntries(VEHICLE_IDS.map((id) => [id, VEHICLES[id].spec.towPoints.map((t) => towAnchor(id, t))])) as Record<VehicleId, Anchor[]>)
if (import.meta.hot) import.meta.hot.data.towPoints = vehicleTowPoints

/** Each vehicle's chassis, set by its physics loop: what a cable hooked to its tow point pulls. */
export const vehicleChassis: Record<VehicleId, RigidBody | null> = Object.fromEntries(VEHICLE_IDS.map((id) => [id, null])) as Record<
  VehicleId,
  RigidBody | null
>

/** Every winch, the vehicles' then the trailers': built once (winches are never added). */
const allWinches = (): readonly { owner: WinchOwner; winch: Winch }[] => everyWinch
let everyWinch: { owner: WinchOwner; winch: Winch }[] = []

/** The vehicle carrying `anchor`, when it is a tow point. */
const carrierOf = (anchor: Anchor | null): VehicleId | null => (anchor?.carrier?.vehicle as VehicleId | undefined) ?? null

/** Whether vehicle `id` is tied to another by a cable: one of its winches hooked to a tow point, or a winch hooked to one of its own. */
export const towLinked = (id: VehicleId): boolean => {
  for (const { owner, winch: w } of allWinches()) {
    const carrier = carrierOf(w.anchor)
    if (carrier && (owner === id || carrier === id)) return true
  }
  return false
}

/**
 * The tightest cable on vehicle `id` (its own winches, on any anchor, and others' on its tow
 * points), written into `out`: its slack, the direction it pulls the vehicle and where it is
 * fastened on it. Returns whether any cable is hooked.
 */
export const tightestCable = (id: VehicleId, out: TowPull): boolean => {
  let hooked = false
  for (const { owner, winch: w } of allWinches()) {
    const own = owner === id && w.attached
    const carrier = w.anchor?.carrier
    if (!own && carrier?.vehicle !== id) continue
    const slack = w.length - w.span
    if (hooked && slack >= out.slack) continue
    hooked = true
    out.slack = slack
    Object.assign(out.direction, own ? w.direction : w.endDirection)
    Object.assign(out.mount, own ? w.spec.mount : carrier!.mount)
  }
  return hooked
}

/** Unhooks every cable hooked to one of vehicle `id`'s tow points: it is being moved away. */
export const detachTowsOn = (id: VehicleId): void => {
  for (const { winch } of allWinches()) if (carrierOf(winch.anchor) === id) winch.detach()
}

/** The vehicle or trailer carrying each winch. */
const ownerOf = new Map<Winch, WinchOwner>([
  ...VEHICLE_IDS.flatMap((id) => vehicleWinches[id].map((w) => [w, id] as const)),
  ...TRAILER_IDS.flatMap((id) => trailerWinches[id].map((w) => [w, id] as const)),
])
export const winchOwner = (winch: Winch): WinchOwner => ownerOf.get(winch)!
everyWinch = [...ownerOf].map(([winch, owner]) => ({ owner, winch }))

/** Whether `owner` is a trailer. */
export const isTrailerOwner = (owner: WinchOwner): owner is TrailerId => (TRAILER_IDS as readonly string[]).includes(owner)

/** Whether the active vehicle works `winch` as its own: one of its winches, or its trailer's. */
export const ownWinch = (winch: Winch, active: VehicleId): boolean => {
  const owner = winchOwner(winch)
  return owner === active || owner === winchTowing.trailerOf(active)
}

const rows: Winch[] = []
/**
 * The winch menu's rows: the active vehicle's winches in spec order, its trailer's, then the other
 * vehicles' winches hooked to its tow points, in fleet order. Remote ones are driven and unhooked from
 * here like its own. Rebuilt on each call into one shared array: read it at once.
 */
export const activeWinches = (): readonly Winch[] => {
  const active = useVehicleStore.getState().active
  rows.length = 0
  for (const w of vehicleWinches[active]) rows.push(w)
  const trailer = winchTowing.trailerOf(active)
  if (trailer) for (const w of trailerWinches[trailer]) rows.push(w)
  for (const other of VEHICLE_IDS) if (other !== active) for (const w of vehicleWinches[other]) if (carrierOf(w.anchor) === active) rows.push(w)
  return rows
}

/** Whether winch `index` is in the selection mask. */
export const isSelected = (selection: number, index: number): boolean => (selection & (1 << index)) !== 0

/** Index of the lowest set bit (0 for an empty mask). */
const lowest = (mask: number): number => (mask ? 31 - Math.clz32(mask & -mask) : 0)

/** The winch being picked for, or the first of the selection. */
export const selectedWinch = (): Winch | undefined => activeWinches()[lowest(useWinchStore.getState().selection)]

/** Whether `winch` is a selected row of the menu: Y / H drive it, whichever vehicle carries it. */
export const isDriven = (winch: Winch): boolean => isSelected(useWinchStore.getState().selection, activeWinches().indexOf(winch))

/** Bit i set: menu row i is hooked (a remote row always is). */
const hookedMask = (): number => activeWinches().reduce((m, w, i) => (w.attached ? m | (1 << i) : m), 0)
const bitCount = (mask: number): number => {
  let n = 0
  for (let m = mask; m; m &= m - 1) n++
  return n
}

/** Ground the cables bend over: set by the scene for the loaded map. */
export const winchGround: { at: GroundAt | null } = { at: null }

/**
 * Anchors `winch`'s cable reaches from its fairlead, over the ground, written into `out`; returns how many.
 * The map's anchors, and the tow points of every vehicle but `owner`, the one carrying the winch;
 * only the nearest props (see `nearestChoices`).
 */
export const reachableAnchors = (winch: Winch, owner: WinchOwner, out: Anchor[]): number => {
  anchorRegistry.query(winch.fairlead, CABLE_LENGTH, out)
  const f = winch.fairlead
  for (const id of VEHICLE_IDS) {
    // Not on the map (a map may mount only some vehicles): its tow points hold its last position.
    if (id === owner || !vehicleChassis[id]) continue
    for (const t of vehicleTowPoints[id]) {
      const p = t.position
      if ((p.x - f.x) ** 2 + (p.y - f.y) ** 2 + (p.z - f.z) ** 2 <= CABLE_LENGTH * CABLE_LENGTH) out.push(t)
    }
  }
  let n = 0
  for (const a of out) if (cableSpan(winch.fairlead, a, winchGround.at) <= CABLE_LENGTH) out[n++] = a
  out.length = n
  return nearestChoices(out, winch.fairlead)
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
  /** The menu's rows (see `activeWinches`), a snapshot taken whenever they change. */
  rows: readonly Winch[]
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
  /** Shift+T: next selection (each winch, then all the hooked ones when two or more are). */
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
  rows: [],
  toggle: () => {
    const winches = activeWinches()
    if (winches.length === 0) return
    const s = get()
    if (s.selecting) return set({ selecting: false })
    // Closed: open on the default winch, its anchors showing.
    if (!winchMenuOpen(s)) return get().select(0)
    const unhook = winches.filter((w, i) => isSelected(s.selection, i) && w.attached)
    if (unhook.length === 0) return set({ selecting: true })
    // The first winch of the selection stays selected if it is the vehicle's own; remote rows go with their cables.
    const kept = winches[lowest(s.selection)]!
    for (const w of unhook) w.detach()
    const first = activeWinches().indexOf(kept)
    set({ hooked: hookedMask(), rows: [...activeWinches()], selection: 1 << Math.max(0, first) })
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
    const carrier = carrierOf(anchor)
    // Never on the vehicle's own tow points.
    const active = useVehicleStore.getState().active
    if (!winch || carrier === active || !ownWinch(winch, active)) return
    const anchorMass = carrier ? totalMass(VEHICLES[carrier].spec) : null
    if (!winch.attach(anchor, winch.fairlead, winchGround.at, anchorMass)) return
    set({ hooked: hookedMask(), selecting: false })
  },
  close: () => set({ selecting: false }),
}))

/** Mirrors the menu rows and hooked winches into the store, from the physics step: a no-op unless they changed. */
export const publishWinch = (): void => {
  const hooked = hookedMask()
  const s = useWinchStore.getState()
  const now = activeWinches()
  if (now.length !== s.rows.length || now.some((w, i) => s.rows[i] !== w)) {
    // Rows came or went (a remote cable hooked or unhooked): the selection follows its winches.
    let selection = 0
    now.forEach((w, i) => {
      const was = s.rows.indexOf(w)
      if (was >= 0 && isSelected(s.selection, was)) selection |= 1 << i
    })
    const picking = s.selecting && selection !== 0
    useWinchStore.setState({ rows: [...now], hooked, selection: selection || 1, selecting: picking })
    return
  }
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
  if (!isDriving()) return
  if (action === 'toggleWinch') useWinchStore.getState().toggle()
  // Closed, the menu opens on the winch after the current selection (the rear one, after the default front one).
  else if (action === 'cycleWinch' && activeWinches().length > 0) useWinchStore.getState().cycle(1)
})
// Another vehicle, or out of the seat: the picking ends. A hooked cable stays hooked.
const offVehicle = useVehicleStore.subscribe((s, prev) => {
  if (s.active !== prev.active) useWinchStore.setState({ selecting: false, selection: 1, hooked: hookedMask(), rows: [...activeWinches()] })
})
const offPlayer = usePlayerStore.subscribe((s, prev) => {
  if (s.mode !== prev.mode) useWinchStore.getState().close()
})
const offCamera = useDebugStore.subscribe((s, prev) => {
  if (s.cameraMode !== prev.cameraMode) useWinchStore.getState().close()
})
import.meta.hot?.dispose(() => {
  offAction()
  offVehicle()
  offPlayer()
  offCamera()
})
