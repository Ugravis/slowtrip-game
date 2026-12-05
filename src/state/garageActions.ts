import type { GarageFocus } from '@/game/camera/garageCamera'
import { sameHitches, type TrailerFit, type VehicleFit } from '@/game/garage'
import { inputManager } from '@/game/input'
import { FACTORY_FITS, FACTORY_TRAILER_FITS, setTrailerFit, setVehicleFit, useFitStore } from './fitStore'
import { GARAGE_ANIMATION_MS, useGarageStore, type GarageTab } from './garageStore'
import { trailerOf, uncoupleFrom } from './trailerStore'
import type { VehicleId } from '@/game/vehicle'

let closeTimer: ReturnType<typeof setTimeout> | null = null

/** Opens the garage on `vehicle` and the trailer it tows, if any: the game pauses, the mouse is freed. */
export const openGarage = (vehicle: VehicleId): void => {
  if (useGarageStore.getState().phase === 'open') return
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = null
  const trailer = trailerOf(vehicle)
  const fits = useFitStore.getState()
  useGarageStore.setState({
    phase: 'open',
    vehicle,
    trailer,
    snapshot: { vehicle: fits.vehicles[vehicle], trailer: trailer ? fits.trailers[trailer] : null },
    tab: 'vehicle',
    focus: 'overview',
    focusToken: useGarageStore.getState().focusToken + 1,
    lit: false,
  })
  inputManager.lockBlocked = true
  inputManager.suspended = true
  if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
}

/** Leaves the garage: `save` keeps the changes, else the fits go back to how they were on entry. */
export const closeGarage = (save: boolean): void => {
  const { phase, vehicle, trailer, snapshot } = useGarageStore.getState()
  if (phase !== 'open' || !vehicle || !snapshot) return
  if (!save) {
    setVehicleFit(vehicle, snapshot.vehicle)
    if (trailer && snapshot.trailer) setTrailerFit(trailer, snapshot.trailer)
  }
  useGarageStore.setState({ phase: 'closing' })
  closeTimer = setTimeout(() => {
    closeTimer = null
    useGarageStore.setState({ phase: 'closed', vehicle: null, trailer: null, snapshot: null })
    inputManager.lockBlocked = false
    inputManager.suspended = false
  }, GARAGE_ANIMATION_MS)
}

/** Frames `focus` (an option unfolded, a tab picked). */
export const focusGarage = (focus: GarageFocus, tab?: GarageTab): void =>
  useGarageStore.setState((s) => ({ focus, tab: tab ?? s.tab, focusToken: s.focusToken + 1 }))

/** Changes the vehicle's fit; a new hitch uncouples its trailer (the trailer's tab stays). */
export const fitVehicle = (patch: Partial<VehicleFit>): void => {
  const { vehicle } = useGarageStore.getState()
  if (!vehicle) return
  const current = useFitStore.getState().vehicles[vehicle]
  const next = { ...current, ...patch }
  if (!sameHitches(current, next)) uncoupleFrom(vehicle)
  setVehicleFit(vehicle, next)
}

export const fitTrailer = (patch: Partial<TrailerFit>): void => {
  const { trailer } = useGarageStore.getState()
  if (!trailer) return
  setTrailerFit(trailer, { ...useFitStore.getState().trailers[trailer], ...patch })
}

/** Back to the factory setup, the vehicle's and its trailer's. */
export const resetGarage = (): void => {
  const { vehicle, trailer } = useGarageStore.getState()
  if (!vehicle) return
  fitVehicle(FACTORY_FITS[vehicle])
  if (trailer) setTrailerFit(trailer, FACTORY_TRAILER_FITS[trailer])
}
