import { create } from 'zustand'
import { factoryFit, factoryTrailerFit, fitHitches, paintSpecOf, type TrailerFit, type VehicleFit } from '@/game/garage'
import { defaultLayout } from '@/game/interior'
import { TRAILER_IDS, type Hitches, type TrailerId } from '@/game/trailer'
import { VEHICLES, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'

/** Factory setup of each vehicle and trailer, as built. */
export const FACTORY_FITS: Record<VehicleId, VehicleFit> = Object.fromEntries(VEHICLE_IDS.map((id) => [id, factoryFit(VEHICLES[id].spec, defaultLayout(id)?.id ?? null, paintSpecOf(id).factory)])) as Record<VehicleId, VehicleFit>
export const FACTORY_TRAILER_FITS: Record<TrailerId, TrailerFit> = Object.fromEntries(TRAILER_IDS.map((id) => [id, factoryTrailerFit(defaultLayout(id)?.id ?? null)])) as Record<TrailerId, TrailerFit>

/**
 * Each vehicle's hitches as fitted in the garage, chassis space: what coupling and the hitch load read,
 * every step. Rebuilt only when a fit changes; never allocated per step.
 */
export const fittedHitches: Record<VehicleId, Hitches> = Object.fromEntries(VEHICLE_IDS.map((id) => [id, fitHitches(VEHICLES[id].spec, FACTORY_FITS[id])])) as Record<
  VehicleId,
  Hitches
>

interface FitState {
  vehicles: Record<VehicleId, VehicleFit>
  trailers: Record<TrailerId, TrailerFit>
}

/** How the garage set up each vehicle and trailer, for this session only. */
export const useFitStore = create<FitState>()(() => ({ vehicles: { ...FACTORY_FITS }, trailers: { ...FACTORY_TRAILER_FITS } }))

export const setVehicleFit = (id: VehicleId, fit: VehicleFit): void => {
  fittedHitches[id] = fitHitches(VEHICLES[id].spec, fit)
  useFitStore.setState((s) => ({ vehicles: { ...s.vehicles, [id]: fit } }))
}

export const setTrailerFit = (id: TrailerId, fit: TrailerFit): void => {
  useFitStore.setState((s) => ({ trailers: { ...s.trailers, [id]: fit } }))
}
