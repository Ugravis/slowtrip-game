import { create } from 'zustand'
import { factoryFit, factoryTrailerFit, fitHitches, paintSpecOf, type TrailerFit, type VehicleFit } from '@/game/garage'
import { defaultLayout } from '@/game/interior'
import { TRAILER_IDS, perTrailer, type Hitches, type TrailerId, type TrailerUnitId } from '@/game/trailer'
import { VEHICLES, VEHICLE_IDS, perVehicle, type VehicleId, type VehicleUnitId } from '@/game/vehicle'
import { vehicleSpecs } from './liveSpecs'

/** Factory setup of each vehicle and trailer model, as built: where each vehicle of that model starts. */
export const FACTORY_FITS: Record<VehicleId, VehicleFit> = Object.fromEntries(VEHICLE_IDS.map((id) => [id, factoryFit(VEHICLES[id].spec, defaultLayout(id)?.id ?? null, paintSpecOf(id).factory)])) as Record<VehicleId, VehicleFit>
export const FACTORY_TRAILER_FITS: Record<TrailerId, TrailerFit> = Object.fromEntries(TRAILER_IDS.map((id) => [id, factoryTrailerFit(defaultLayout(id)?.id ?? null)])) as Record<TrailerId, TrailerFit>

/**
 * Each vehicle's hitches as fitted in the garage, chassis space: what coupling and the hitch load read,
 * every step. Rebuilt only when a fit changes; never allocated per step.
 */
export const fittedHitches: Record<VehicleUnitId, Hitches> = perVehicle((unit, model) => fitHitches(vehicleSpecs[unit], FACTORY_FITS[model]))

interface FitState {
  vehicles: Record<VehicleUnitId, VehicleFit>
  trailers: Record<TrailerUnitId, TrailerFit>
}

/** How the garage set up each vehicle and trailer on the map, for this session only: two of one model are set up apart. */
export const useFitStore = create<FitState>()(() => ({
  vehicles: perVehicle((_, model) => FACTORY_FITS[model]),
  trailers: perTrailer((_, model) => FACTORY_TRAILER_FITS[model]),
}))

export const setVehicleFit = (id: VehicleUnitId, fit: VehicleFit): void => {
  fittedHitches[id] = fitHitches(vehicleSpecs[id], fit)
  useFitStore.setState((s) => ({ vehicles: { ...s.vehicles, [id]: fit } }))
}

export const setTrailerFit = (id: TrailerUnitId, fit: TrailerFit): void => {
  useFitStore.setState((s) => ({ trailers: { ...s.trailers, [id]: fit } }))
}
