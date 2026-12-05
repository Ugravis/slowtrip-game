import type { CargoHold } from '@/game/cargo'
import { Doors, layoutsOf, type FitoutLayout, type InteriorSpec } from '@/game/interior'
import type { CargoBaySpec } from '@/game/cargo'
import { TRAILERS, type TrailerId } from '@/game/trailer'
import { VEHICLES, type VehicleId } from '@/game/vehicle'
import { vehicleCargo } from './cargoStore'
import { interiorDoors, type InteriorHost } from './interiorStore'
import { trailerCargo } from './trailerStore'

/** The parts of a spec a layout rewrites. */
interface Fitted {
  mass: number
  interior?: InteriorSpec
  cargo?: CargoBaySpec
}

const specOf = (host: InteriorHost): Fitted => (host in VEHICLES ? VEHICLES[host as VehicleId].spec : TRAILERS[host as TrailerId].spec) as Fitted
const holdOf = (host: InteriorHost): CargoHold => (host in VEHICLES ? vehicleCargo[host as VehicleId] : trailerCargo[host as TrailerId])

/** Factory mass of each host with a layout: the layouts weigh against it. */
const BASE_MASS: Partial<Record<InteriorHost, number>> = {}

export const layoutOf = (host: InteriorHost, id: string | null): FitoutLayout | undefined => layoutsOf(host).find((l) => l.id === id)

/** Whether `host` may wear layout `id` now: the goods on board must fit its bay. */
export const canWear = (host: InteriorHost, id: string): boolean => {
  const layout = layoutOf(host, id)
  return layout !== undefined && holdOf(host).fitsIn(layout.cargo)
}

/**
 * Puts layout `id` on `host`: its room, its bay and its weight go into the live spec (the scene and
 * the physics read it from there: a hold change bumps the version, the sim re-reads the mass),
 * its doors start closed. Returns false (nothing changed) if the load on board would not fit.
 */
export const applyLayout = (host: InteriorHost, id: string | null): boolean => {
  const layout = layoutOf(host, id)
  if (!layout) return false
  const spec = specOf(host)
  if (spec.interior === layout.interior) return true
  if (!holdOf(host).setBay(layout.cargo)) return false
  BASE_MASS[host] ??= spec.mass - (layoutOf(host, currentId(host) ?? null)?.mass ?? 0)
  spec.mass = BASE_MASS[host]! + layout.mass
  spec.interior = layout.interior
  spec.cargo = layout.cargo
  interiorDoors[host] = new Doors(layout.interior)
  return true
}

const currentId = (host: InteriorHost): string | undefined => layoutsOf(host).find((l) => l.interior === specOf(host).interior)?.id
