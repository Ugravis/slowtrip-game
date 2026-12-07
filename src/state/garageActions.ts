import type { GarageFocus } from '@/game/camera/garageCamera'
import { sameHitches, type TrailerFit, type VehicleFit } from '@/game/garage'
import { inputManager } from '@/game/input'
import type { InteriorSpec } from '@/game/interior'
import { applyLayout } from './fitout'
import { FACTORY_FITS, FACTORY_TRAILER_FITS, setTrailerFit, setVehicleFit, useFitStore } from './fitStore'
import { GARAGE_ANIMATION_MS, garageView, showroomDoors, useGarageStore, type GarageTab, type ShowHotspot } from './garageStore'
import { useHudStore } from './hudStore'
import { trailerOf, uncoupleFrom } from './trailerStore'
import { TRAILER_UNITS, trailerModelOf, type TrailerUnitId } from '@/game/trailer'
import { VEHICLE_UNITS, modelOf, type VehicleUnitId } from '@/game/vehicle'

let closeTimer: ReturnType<typeof setTimeout> | null = null

/** Opens the garage on `vehicle` and the trailer it tows, if any: the game pauses, the mouse is freed. */
export const openGarage = (vehicle: VehicleUnitId): void => {
  if (useGarageStore.getState().phase === 'open') return
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = null
  const trailer = trailerOf(vehicle)
  const fits = useFitStore.getState()
  // The head-up display preview opens folded.
  useHudStore.setState({ previewExtended: false })
  useGarageStore.setState({
    phase: 'open',
    vehicle,
    trailer,
    snapshot: { vehicle: fits.vehicles[vehicle], trailer: trailer ? fits.trailers[trailer] : null },
    tab: 'vehicle',
    focus: 'overview',
    focusToken: useGarageStore.getState().focusToken + 1,
    lit: false,
    hotspots: [],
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
    putVehicleFit(vehicle, snapshot.vehicle)
    if (trailer && snapshot.trailer) putTrailerFit(trailer, snapshot.trailer)
  }
  useGarageStore.setState({ phase: 'closing' })
  closeTimer = setTimeout(() => {
    closeTimer = null
    useGarageStore.setState({ phase: 'closed', vehicle: null, trailer: null, snapshot: null })
    inputManager.lockBlocked = false
    inputManager.suspended = false
  }, GARAGE_ANIMATION_MS)
}

/** Does what a showroom dot stands for: opens or closes a door, flips a switch, folds the seats into a bed. */
export const triggerHotspot = (spot: ShowHotspot, interior: InteriorSpec | undefined): void => {
  if (interior) {
    const doors = showroomDoors(interior)
    if (spot.kind === 'door') doors.toggle(spot.index)
    else if (spot.kind === 'fixture') doors.toggleFixture(spot.index)
    else if (spot.kind === 'convert') doors.toggleNight()
    else doors.flip(spot.index)
  }
  garageView.invalidate()
}

/** Frames `focus` (an option unfolded, a tab picked). */
export const focusGarage = (focus: GarageFocus, tab?: GarageTab): void =>
  useGarageStore.setState((s) => ({ focus, tab: tab ?? s.tab, focusToken: s.focusToken + 1 }))

/** Sets a fit, its layout worn first (a layout the load on board does not fit refuses the whole change). */
const putVehicleFit = (id: VehicleUnitId, fit: VehicleFit): boolean => {
  if (fit.layout !== null && !applyLayout(id, fit.layout)) return false
  setVehicleFit(id, fit)
  return true
}

const putTrailerFit = (id: TrailerUnitId, fit: TrailerFit): boolean => {
  if (fit.layout !== null && !applyLayout(id, fit.layout)) return false
  setTrailerFit(id, fit)
  return true
}

/** Changes the vehicle's fit; a new hitch uncouples its trailer (the trailer's tab stays). */
export const fitVehicle = (patch: Partial<VehicleFit>): void => {
  const { vehicle } = useGarageStore.getState()
  if (!vehicle) return
  const current = useFitStore.getState().vehicles[vehicle]
  const next = { ...current, ...patch }
  if (!putVehicleFit(vehicle, next)) return
  if (!sameHitches(current, next)) uncoupleFrom(vehicle)
}

export const fitTrailer = (patch: Partial<TrailerFit>): void => {
  const { trailer } = useGarageStore.getState()
  if (!trailer) return
  putTrailerFit(trailer, { ...useFitStore.getState().trailers[trailer], ...patch })
}

/** The head-up display's color on every vehicle, not only the one in the garage (Back restores only that one). */
export const fitAllHuds = (hudColor: string): void => {
  const fits = useFitStore.getState().vehicles
  for (const id of VEHICLE_UNITS) if (fits[id].hudColor !== hudColor) setVehicleFit(id, { ...fits[id], hudColor })
}

/** Back to the factory setup, the vehicle's and its trailer's. */
export const resetGarage = (): void => {
  const { vehicle, trailer } = useGarageStore.getState()
  if (!vehicle) return
  fitVehicle(FACTORY_FITS[modelOf(vehicle)])
  if (trailer) putTrailerFit(trailer, FACTORY_TRAILER_FITS[trailerModelOf(trailer)])
}

/** Every vehicle and trailer back to its factory setup (a restart: the holds are emptied first, so every layout fits). */
export const restoreFactoryFits = (): void => {
  for (const id of VEHICLE_UNITS) putVehicleFit(id, FACTORY_FITS[modelOf(id)])
  for (const id of TRAILER_UNITS) putTrailerFit(id, FACTORY_TRAILER_FITS[trailerModelOf(id)])
}
