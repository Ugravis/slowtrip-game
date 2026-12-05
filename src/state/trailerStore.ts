import type { RigidBody } from '@dimforge/rapier3d-compat'
import { create } from 'zustand'
import type { Vec3 } from '@/game/core/math'
import { CargoHold } from '@/game/cargo'
import {
  TRAILERS,
  TRAILER_IDS,
  canCouple,
  canUncouple,
  hitchFor,
  hitchPoint,
  nearestCoupler,
  usableHitches,
  type CouplerCandidate,
  type CouplerKind,
  type RampPhase,
  type Trailer,
  type TrailerId,
} from '@/game/trailer'
import { VEHICLE_IDS, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { headingOf, rotate, toWorld, yawQuat } from '@/game/vehicle/attitude'
import { useCargoStore, vehicleCargo } from './cargoStore'
import { fittedHitches } from './fitStore'
import { vehicleChassis, winchTowing } from './winchStore'

/** What each trailer carries. Kept across hot updates, like the vehicles' holds. */
export const trailerCargo: Record<TrailerId, CargoHold> =
  import.meta.hot?.data.trailerCargo ?? (Object.fromEntries(TRAILER_IDS.map((id) => [id, new CargoHold(TRAILERS[id].spec.cargo)])) as Record<TrailerId, CargoHold>)
if (import.meta.hot) import.meta.hot.data.trailerCargo = trailerCargo

/** What a carrier straps on its deck: vehicles, and trailers. */
export type Carried = VehicleId | TrailerId

/** Whether `id` names a trailer rather than a vehicle. */
export const isTrailerId = (id: Carried): id is TrailerId => id in TRAILERS

/** A trailer in the scene: towed by a vehicle, carrying vehicles and trailers. */
export type LiveTrailer = Trailer<VehicleId, Carried>

/** Live trailers, registered by their scene component (null while not in the scene). */
export const trailers: Record<TrailerId, LiveTrailer | null> = Object.fromEntries(TRAILER_IDS.map((id) => [id, null])) as Record<
  TrailerId,
  LiveTrailer | null
>

/**
 * Each vehicle's brakes as of its last step, for the trailer it tows: the overrun brake (0 to 1, see
 * `trailerBrake`), the parking brake, and whether it rolls or pulls (standing, the trailer holds still).
 */
export interface TowBrakes {
  brake: number
  handbrake: boolean
  rolling: boolean
}

export const towBrakes: Record<VehicleId, TowBrakes> = Object.fromEntries(
  VEHICLE_IDS.map((id) => [id, { brake: 0, handbrake: true, rolling: false }]),
) as Record<VehicleId, TowBrakes>

/** The trailer coupled to `vehicle`, if any. */
export const trailerOf = (vehicle: VehicleId): TrailerId | null => {
  for (const id of TRAILER_IDS) if (trailers[id]?.tractor?.id === vehicle) return id
  return null
}
winchTowing.trailerOf = trailerOf

/** Every vehicle's simulation, registered by its drive loop (null while not in the scene): what a carrier straps. */
export const vehicleSims: Record<VehicleId, VehicleSim | null> = Object.fromEntries(VEHICLE_IDS.map((id) => [id, null])) as Record<
  VehicleId,
  VehicleSim | null
>

/** The carrier `load` (a vehicle or a trailer) is strapped on, if any. */
export const carrierOf = (load: Carried): TrailerId | null => {
  for (const id of TRAILER_IDS) {
    const t = trailers[id]
    if (t && t.strapped.length > 0 && t.strapped.some((v) => v.id === load)) return id
  }
  return null
}

/**
 * Whether `sim` stands on the trailer `chassis`: at least half its wheels on it (deck or ramps), none
 * on anything else that moves. Overhanging wheels, in the air, do not count against it.
 */
const standsOn = (sim: VehicleSim, chassis: RigidBody): boolean => {
  let on = 0
  for (let i = 0; i < sim.wheelStates.length; i++) {
    const g = sim.wheelGround[i]
    if (g === chassis) on++
    else if (g || sim.wheelStates[i]!.inContact) return false
  }
  return on * 2 >= sim.wheelStates.length
}

/** Below this speed (m/s) a vehicle on a deck counts as standing still: it may be strapped. */
const STRAP_SPEED = 0.3

/**
 * Vehicles and trailers that can be strapped on carrier `id`: standing still on its deck, every wheel
 * on it, not strapped yet, not the one towing it. A trailer goes loose, or with the vehicle towing it
 * (strapped with it, or already); never carrying vehicles itself. Written into `out`.
 */
export const strappable = (id: TrailerId, out: Carried[]): Carried[] => {
  out.length = 0
  const t = trailers[id]
  if (!t?.spec.carrier) return out
  const still = (sim: VehicleSim): boolean => standsOn(sim, t.chassis) && Math.abs(sim.forwardSpeed() - t.sim.forwardSpeed()) < STRAP_SPEED
  for (const v of VEHICLE_IDS) {
    const sim = vehicleSims[v]
    if (!sim || v === t.tractor?.id || carrierOf(v)) continue
    if (still(sim)) out.push(v)
  }
  for (const o of TRAILER_IDS) {
    const other = trailers[o]
    if (!other || o === id || other.strapped.length > 0 || carrierOf(o)) continue
    const tractor = other.tractor?.id
    if (tractor && !out.includes(tractor) && carrierOf(tractor) !== id) continue
    if (still(other.sim)) out.push(o)
  }
  return out
}

interface TrailerState {
  /** Free trailer the active vehicle's hitch takes, its coupler in reach: offered for coupling. */
  offer: TrailerId | null
  /** Trailer coupled to the active vehicle. */
  coupled: TrailerId | null
  /** The active vehicle stands still: its trailer may be uncoupled. */
  stopped: boolean
  /** The coupled carrier's ramps; null when it is no carrier. */
  ramps: RampPhase | null
  /** Vehicles and trailers standing still on the coupled carrier's deck, ready to be strapped (the train stopped). */
  onDeck: number
  /** Vehicles and trailers strapped on the coupled carrier. */
  strapped: number
  /** The carrier the active vehicle itself is strapped on. */
  carriedOn: TrailerId | null
}

export const useTrailerStore = create<TrailerState>()(() => ({ offer: null, coupled: null, stopped: true, ramps: null, onDeck: 0, strapped: 0, carriedOn: null }))

const ready: Carried[] = []

const candidates: CouplerCandidate<TrailerId>[] = TRAILER_IDS.map((id) => ({
  id,
  kind: TRAILERS[id].spec.coupler.kind,
  point: { x: 0, y: 0, z: 0 },
  free: false,
  drawbarRange: TRAILERS[id].spec.coupler.drawbarRange,
}))
const local: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Mirrors the active vehicle's coupling state into the store, from the physics step: a no-op unless
 * it changed. Coupling is offered from the driver's seat only, backing up slowly.
 */
export const publishTrailers = (active: VehicleId, sim: VehicleSim, driving: boolean): void => {
  const coupled = trailerOf(active)
  const hitches = usableHitches(fittedHitches[active], !vehicleCargo[active].empty)
  let offer: TrailerId | null = null
  const speed = sim.forwardSpeed()
  if (driving && (hitches.hitch || hitches.gooseneck) && !coupled && canCouple(speed)) {
    for (const c of candidates) {
      const t = trailers[c.id]
      // Strapped on a carrier, it is cargo: nothing couples to it.
      c.free = t !== null && t.tractor === null && !carrierOf(c.id)
      if (t) Object.assign(c.point, t.couplerPoint())
    }
    const q = sim.chassis.rotation()
    const p = sim.chassis.translation()
    offer = nearestCoupler(
      candidates,
      (kind) => hitchFor(hitches, kind) !== undefined,
      (kind: CouplerKind) => toWorld(p, q, hitchPoint(hitchFor(hitches, kind)!, kind, local)),
    )
  }
  const stopped = canUncouple(speed)
  const carrier = coupled ? trailers[coupled] : null
  const ramps = carrier?.ramps?.phase ?? null
  const deck = ramps !== null && stopped ? strappable(coupled!, ready).length : 0
  const strapped = carrier?.strapped.length ?? 0
  const s = useTrailerStore.getState()
  if (s.offer !== offer || s.coupled !== coupled || s.stopped !== stopped || s.ramps !== ramps || s.onDeck !== deck || s.strapped !== strapped || s.carriedOn !== null)
    useTrailerStore.setState({ offer, coupled, stopped, ramps, onDeck: deck, strapped, carriedOn: null })
}

/** The active vehicle is strapped on `carrier`: no coupling from its seat, only that to show. */
export const publishStrapped = (carrier: TrailerId): void => {
  const s = useTrailerStore.getState()
  if (s.carriedOn !== carrier) useTrailerStore.setState({ offer: null, coupled: null, stopped: true, ramps: null, onDeck: 0, strapped: 0, carriedOn: carrier })
}

/** The carrier coupled to the active vehicle, if any. */
const coupledCarrier = (active: VehicleId): LiveTrailer | null => {
  const id = trailerOf(active)
  const t = id ? trailers[id] : null
  return t?.ramps ? t : null
}

/** Views re-read the load (weights, strapped vehicles). */
const bumpLoad = (): void => useCargoStore.setState((s) => ({ revision: s.revision + 1 }))

/** Lowers the active vehicle's carrier's ramps, once the train stands still. */
export const lowerRamps = (active: VehicleId): void => {
  if (!useTrailerStore.getState().stopped) return
  coupledCarrier(active)?.ramps!.lower()
}

/** Raises the active vehicle's carrier's ramps. */
export const raiseRamps = (active: VehicleId): void => coupledCarrier(active)?.ramps!.raise()

/** Straps every vehicle standing still on the active vehicle's carrier. */
export const strapCoupled = (active: VehicleId): void => {
  const t = coupledCarrier(active)
  const id = trailerOf(active)
  if (!t || !id || !useTrailerStore.getState().stopped) return
  for (const v of strappable(id, ready)) {
    if (isTrailerId(v)) {
      const other = trailers[v]!
      t.strap(v, other.sim.bodies, other.spec.mass + other.payloadMass, other.sim)
    } else {
      const sim = vehicleSims[v]!
      t.strap(v, sim.bodies, sim.spec.mass + sim.payloadMass, sim)
    }
  }
  bumpLoad()
}

/** Releases every vehicle strapped on the active vehicle's carrier. */
export const unstrapCoupled = (active: VehicleId): void => {
  const t = coupledCarrier(active)
  if (!t) return
  t.unstrap()
  bumpLoad()
}

/** Releases `vehicle` (or a trailer) from the carrier it is strapped on, if any (teleports, respawns, putting it back upright). */
export const unstrapVehicle = (vehicle: Carried): void => {
  const id = carrierOf(vehicle)
  if (!id) return
  trailers[id]!.unstrap(vehicle)
  bumpLoad()
}

/** What `id` carries, goods and strapped vehicles, in kg. */
export const trailerLoad = (id: TrailerId): number => {
  const strapped = trailers[id]?.strapped ?? []
  return trailerCargo[id].mass + strapped.reduce((s, v) => s + v.mass, 0)
}

/** Couples the offered trailer to the active vehicle. */
export const coupleOffered = (active: VehicleId): void => {
  const { offer } = useTrailerStore.getState()
  const trailer = offer ? trailers[offer] : null
  const chassis = vehicleChassis[active]
  const hitch = trailer ? hitchFor(usableHitches(fittedHitches[active], !vehicleCargo[active].empty), trailer.spec.coupler.kind) : undefined
  if (!trailer || !chassis || !hitch || trailer.tractor) return
  trailer.couple({ id: active, chassis, hitch: hitchPoint(hitch, trailer.spec.coupler.kind, { x: 0, y: 0, z: 0 }) })
  useTrailerStore.setState({ offer: null, coupled: offer })
  // The saddle's height, the weight shown: views re-read the couplings.
  useCargoStore.setState((s) => ({ revision: s.revision + 1 }))
}

/** Uncouples the active vehicle's trailer, once it stands still. */
export const uncoupleActive = (active: VehicleId): void => {
  if (!useTrailerStore.getState().stopped) return
  uncoupleFrom(active)
}

/**
 * Puts `vehicle`'s trailer back upright in line behind it, still coupled: after the vehicle was put
 * back on its wheels (R), where it stands.
 */
export const resetCoupled = (vehicle: VehicleId): void => {
  const id = trailerOf(vehicle)
  const trailer = id ? trailers[id] : null
  const tractor = trailer?.tractor
  if (!trailer || !tractor) return
  const yaw = headingOf(tractor.chassis.rotation())
  const hitch = toWorld(tractor.chassis.translation(), tractor.chassis.rotation(), tractor.hitch)
  // The coupler on the hitch, the trailer facing the same way; coupling then levels it on its axle.
  const coupler = rotate(yawQuat(yaw), trailer.spec.coupler.mount)
  trailer.resetPose({ x: hitch.x - coupler.x, y: hitch.y - coupler.y, z: hitch.z - coupler.z }, yaw)
  trailer.couple(tractor)
}

/** Uncouples whatever trailer `vehicle` tows (teleports, respawns, the vehicle leaving the scene). */
export const uncoupleFrom = (vehicle: VehicleId): void => {
  const id = trailerOf(vehicle)
  if (!id) return
  trailers[id]!.uncouple()
  useTrailerStore.setState({ coupled: null })
  useCargoStore.setState((s) => ({ revision: s.revision + 1 }))
}
