import { useMemo } from 'react'
import type { TrailerUnitId } from '@/game/trailer'
import type { VehicleUnitId } from '@/game/vehicle'
import { trailerName, unitName, useLangStore } from '@/i18n'
import { useVehicleStore } from '@/state/vehicleStore'

export interface Names {
  vehicle: (unit: VehicleUnitId) => string
  trailer: (unit: TrailerUnitId) => string
}

/** Names of the vehicles and trailers on the map, numbered when two share a model; re-made when the language or the fleet changes. */
export const useNames = (): Names => {
  const lang = useLangStore((s) => s.lang)
  const fleet = useVehicleStore((s) => s.fleet)
  return useMemo(() => ({ vehicle: (u) => unitName(lang, u, fleet), trailer: (u) => trailerName(lang, u) }), [lang, fleet])
}
