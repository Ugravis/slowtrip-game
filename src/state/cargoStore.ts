import { create } from 'zustand'
import { CargoHold, type GoodId } from '@/game/cargo'
import { CargoZone } from '@/game/interact'
import { VEHICLES, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'
import { interactionSystem } from './interactStore'

/** What each vehicle carries. Kept across hot updates, like the fuel tanks. */
export const vehicleCargo: Record<VehicleId, CargoHold> =
  import.meta.hot?.data.cargo ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, new CargoHold(VEHICLES[id].spec.cargo)])) as Record<VehicleId, CargoHold>)
if (import.meta.hot) import.meta.hot.data.cargo = vehicleCargo

interface CargoState {
  /** Pad whose cargo window is open, null when closed. */
  zone: CargoZone | null
  /** Bumped on every load or delivery: the HUD and the bay views re-read the holds then, never per frame. */
  revision: number
}

export const useCargoStore = create<CargoState>()(() => ({ zone: null, revision: 0 }))

/**
 * Mirrors the open cargo window into the store, from the physics step: a no-op unless it changed.
 * Leaving the pad's reach closes it.
 */
export const publishCargo = (): void => {
  const current = interactionSystem.current
  const open = current instanceof CargoZone && current.open ? current : null
  const { zone } = useCargoStore.getState()
  if (zone === open) return
  if (zone) zone.open = false
  useCargoStore.setState({ zone: open })
}

export const closeCargo = (): void => {
  const { zone } = useCargoStore.getState()
  if (!zone) return
  zone.open = false
  useCargoStore.setState({ zone: null })
}

/**
 * Loads (n > 0) or unloads (n < 0) units of `good` at the open pad, into or out of `hold`: the
 * vehicle's or its trailer's, as the player picks. Returns how many moved.
 */
export const transferCargo = (hold: CargoHold, good: GoodId, n: number): number => {
  const { zone, revision } = useCargoStore.getState()
  if (!zone) return 0
  const moved = n > 0 ? zone.site.loadInto(hold, good, n) : zone.site.unloadFrom(hold, good, -n)
  if (moved > 0) useCargoStore.setState({ revision: revision + 1 })
  return moved
}

/**
 * Debug: brings the vehicle's load to `kg` with dev ballast, on top of the goods on board (never
 * below them) and within its bay's rating; returns the ballast now on board.
 */
export const setDevCargo = (vehicle: VehicleId, kg: number): number => {
  const hold = vehicleCargo[vehicle]
  hold.unload('dev', hold.counts.dev)
  hold.load('dev', kg - hold.mass)
  useCargoStore.setState((s) => ({ revision: s.revision + 1 }))
  return hold.counts.dev
}
