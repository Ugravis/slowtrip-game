import type { CargoHold } from '@/game/cargo'
import { BARE_MASS, Doors, layoutsOf, type FitoutLayout, type InteriorSpec, type LayoutHost } from '@/game/interior'
import type { CargoBaySpec } from '@/game/cargo'
import { trailerModelOf, type TrailerUnitId } from '@/game/trailer'
import { isVehicleUnit, modelOf } from '@/game/vehicle'
import { vehicleCargo } from './cargoStore'
import { interiorDoors, type InteriorHost } from './interiorStore'
import { trailerSpecs, vehicleSpecs } from './liveSpecs'
import { trailerCargo } from './trailerStore'

/** The parts of a spec a layout rewrites. */
interface Fitted {
  mass: number
  interior?: InteriorSpec
  cargo?: CargoBaySpec
}

const specOf = (host: InteriorHost): Fitted => (isVehicleUnit(host) ? vehicleSpecs[host] : trailerSpecs[host as TrailerUnitId]) as Fitted
const holdOf = (host: InteriorHost): CargoHold => (isVehicleUnit(host) ? vehicleCargo[host] : trailerCargo[host as TrailerUnitId])
/** The model a host is built on: what its layouts and bare mass are listed under. */
export const hostModel = (host: InteriorHost): LayoutHost => (isVehicleUnit(host) ? modelOf(host) : trailerModelOf(host as TrailerUnitId))

export const layoutOf = (host: InteriorHost, id: string | null): FitoutLayout | undefined => layoutsOf(hostModel(host)).find((l) => l.id === id)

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
  spec.mass = BARE_MASS[hostModel(host)]! + layout.mass
  spec.interior = layout.interior
  spec.cargo = layout.cargo
  interiorDoors[host] = new Doors(layout.interior)
  return true
}
