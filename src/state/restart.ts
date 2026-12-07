import type { StoreApi } from 'zustand'
import { GOOD_IDS } from '@/game/cargo'
import { VEHICLE_UNITS } from '@/game/vehicle'
import { closeCargo, useCargoStore, vehicleCargo } from './cargoStore'
import { useDebugStore } from './debugStore'
import { restoreFactoryFits } from './garageActions'
import { useInteractStore } from './interactStore'
import { interiorDoors } from './interiorStore'
import { usePauseStore } from './pauseStore'
import { usePlayerStore } from './playerStore'
import { useQuickMenuStore } from './quickMenuStore'
import { resetStats } from './statsStore'
import { towBrakes, trailerCargo, useTrailerStore } from './trailerStore'
import { vehicleDamage, vehicleFuel, vehicleIgnition, vehicleTipper, useVehicleStore } from './vehicleStore'
import { trailerWinches, useWinchStore, vehicleWinches } from './winchStore'

const resetStore = <T,>(store: Pick<StoreApi<T>, 'setState' | 'getInitialState'>): void => store.setState(store.getInitialState(), true)

/**
 * A new game on the same map, without a reload: every hold emptied, every fit back to the factory's,
 * tanks full, engines off, damage repaired, cables in, doors shut, the driver in the first vehicle; then
 * the actors are built anew at the spawn. The settings (language, map, seed, debug tuning) stay.
 * The shared objects are reset in place: the physics loops and the HUD hold references to them.
 */
export const restartGame = (): void => {
  closeCargo()
  for (const hold of [...Object.values(vehicleCargo), ...Object.values(trailerCargo)]) {
    for (const good of GOOD_IDS) hold.unload(good, hold.counts[good])
  }
  restoreFactoryFits()
  for (const id of VEHICLE_UNITS) {
    vehicleFuel[id].setShare(1)
    vehicleIgnition[id].stop()
    vehicleDamage[id].repair()
    vehicleTipper[id]?.reset()
    Object.assign(towBrakes[id], { brake: 0, handbrake: true, rolling: false })
  }
  resetStats()
  for (const winch of [...Object.values(vehicleWinches), ...Object.values(trailerWinches)].flat()) winch.detach()
  for (const doors of Object.values(interiorDoors)) doors?.reset()
  resetStore(useVehicleStore)
  resetStore(usePlayerStore)
  resetStore(useWinchStore)
  resetStore(useTrailerStore)
  resetStore(useCargoStore)
  resetStore(useInteractStore)
  resetStore(useQuickMenuStore)
  useDebugStore.getState().setCameraMode('player')
  usePauseStore.setState((s) => ({ run: s.run + 1 }))
}
