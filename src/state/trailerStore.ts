import { create } from 'zustand'
import type { Vec3 } from '@/game/core/math'
import { CargoHold } from '@/game/cargo'
import { TRAILERS, TRAILER_IDS, accepts, canCouple, canUncouple, hitchPoint, nearestCoupler, type CouplerCandidate, type CouplerKind, type Trailer, type TrailerId } from '@/game/trailer'
import { VEHICLES, VEHICLE_IDS, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { headingOf, rotate, toWorld, yawQuat } from '@/game/vehicle/attitude'
import { useCargoStore } from './cargoStore'
import { vehicleChassis } from './winchStore'

/** What each trailer carries. Kept across hot updates, like the vehicles' holds. */
export const trailerCargo: Record<TrailerId, CargoHold> =
  import.meta.hot?.data.trailerCargo ?? (Object.fromEntries(TRAILER_IDS.map((id) => [id, new CargoHold(TRAILERS[id].spec.cargo)])) as Record<TrailerId, CargoHold>)
if (import.meta.hot) import.meta.hot.data.trailerCargo = trailerCargo

/** Live trailers, registered by their scene component (null while not in the scene). */
export const trailers: Record<TrailerId, Trailer<VehicleId> | null> = Object.fromEntries(TRAILER_IDS.map((id) => [id, null])) as Record<
  TrailerId,
  Trailer<VehicleId> | null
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

interface TrailerState {
  /** Free trailer the active vehicle's hitch takes, its coupler in reach: offered for coupling. */
  offer: TrailerId | null
  /** Trailer coupled to the active vehicle. */
  coupled: TrailerId | null
  /** The active vehicle stands still: its trailer may be uncoupled. */
  stopped: boolean
}

export const useTrailerStore = create<TrailerState>()(() => ({ offer: null, coupled: null, stopped: true }))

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
  const hitch = sim.spec.hitch
  let offer: TrailerId | null = null
  const speed = sim.forwardSpeed()
  if (driving && hitch && !coupled && canCouple(speed)) {
    for (const c of candidates) {
      const t = trailers[c.id]
      c.free = t !== null && t.tractor === null
      if (t) Object.assign(c.point, t.couplerPoint())
    }
    const q = sim.chassis.rotation()
    const p = sim.chassis.translation()
    offer = nearestCoupler(
      candidates,
      (kind) => accepts(hitch.kind, kind),
      (kind: CouplerKind) => toWorld(p, q, hitchPoint(hitch, kind, local)),
    )
  }
  const stopped = canUncouple(speed)
  const s = useTrailerStore.getState()
  if (s.offer !== offer || s.coupled !== coupled || s.stopped !== stopped) useTrailerStore.setState({ offer, coupled, stopped })
}

/** Couples the offered trailer to the active vehicle. */
export const coupleOffered = (active: VehicleId): void => {
  const { offer } = useTrailerStore.getState()
  const trailer = offer ? trailers[offer] : null
  const chassis = vehicleChassis[active]
  const hitch = VEHICLES[active].spec.hitch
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
