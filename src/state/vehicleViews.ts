import { hasRearView } from '@/game/camera/vehicleView'
import { inputManager } from '@/game/input'
import { VEHICLES, VEHICLE_IDS, bodyBounds, modelOf, type VehicleId } from '@/game/vehicle'
import { isDriving, usePlayerStore } from './playerStore'
import { barLinks } from './towBarStore'
import { useTrailerStore } from './trailerStore'
import { useVehicleStore } from './vehicleStore'

const BODY_LENGTH = Object.fromEntries(
  VEHICLE_IDS.map((id) => {
    const b = bodyBounds(VEHICLES[id].spec)
    return [id, b.max.z - b.min.z]
  }),
) as Record<VehicleId, number>

/** Whether the active vehicle offers the rear view: long, or towing a trailer or a vehicle on a bar. */
export const rearViewOffered = (): boolean => {
  const { active } = useVehicleStore.getState()
  const towing = useTrailerStore.getState().coupled !== null || barLinks.some((l) => l.tractor === active)
  return hasRearView(BODY_LENGTH[modelOf(active)], towing)
}

// Kept out of the player store: the trailer store imports it, through the winch store.
const offAction = inputManager.onAction((action) => {
  if (action === 'toggleView' && isDriving()) usePlayerStore.getState().toggleView(rearViewOffered())
})
// Another vehicle starts in the chase view: the rear view is not kept.
const offVehicle = useVehicleStore.subscribe((s, prev) => {
  const player = usePlayerStore.getState()
  if (s.active !== prev.active && player.vehicleView === 'rear') player.setView('chase')
})
// A hot update registers fresh listeners: drop these, or V would cycle twice.
import.meta.hot?.dispose(() => {
  offAction()
  offVehicle()
})
