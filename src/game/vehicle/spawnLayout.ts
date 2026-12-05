import { TRAILERS, TRAILER_IDS, type TrailerId } from '@/game/trailer/trailerConfig'
import { bodyBounds, VEHICLES, VEHICLE_IDS, type VehicleId, type VehicleSpec } from './vehicleConfig'

/** Clearance around the largest vehicle inside its parking slot, per side, in meters. */
const SLOT_MARGIN = 0.75
/** Distance from the slots' front line to the silhouette, in meters. */
const SILHOUETTE_GAP = 3
/** Zone border around the slots and the silhouette, in meters. */
const ZONE_MARGIN = 1.5
/** Gap between the vehicle slots' back line and the trailer slots' front line, in meters: a short reverse. */
const TRAILER_GAP = 14
/** Gap between the trailer slots' back line and the tracked vehicles' front line, in meters. */
const TRACKED_GAP = 10

/**
 * The vehicle each trailer parks behind: one whose hitch takes it, or for the carriers one worth loading (the
 * heavy tractor, the only one taking them, backs up to them between the rows). One trailer per vehicle.
 */
const TRAILER_BEHIND: Record<TrailerId, VehicleId> = {
  compact: 'sedan',
  utility: 'van4x4',
  drawbar: 'rigidTruck',
  lowSemi: 'tractor',
  highSemi: 'heavyTractor',
  carTrailer: 'independent',
  lowboy: 'military',
  flatbed: 'truck',
  caravan: 'solidAxle',
}

/** Offset from the map spawn point, on the ground plane. */
export interface PlanarOffset {
  x: number
  z: number
}

export interface SpawnSlot {
  id: VehicleId
  /** Slot center. Wheeled vehicles park at z = 0, the tracked ones on a row behind the trailers. */
  center: PlanarOffset
  /** Chassis origin that centers the vehicle's footprint in the slot, facing -Z. */
  chassis: PlanarOffset
}

export interface TrailerSlot {
  id: TrailerId
  center: PlanarOffset
  /** Chassis origin that centers the trailer's footprint (coupler included) in the slot, facing -Z. */
  chassis: PlanarOffset
}

/**
 * Parking layout around the map spawn point: one slot per vehicle, side by side
 * and facing north (-Z), every slot the size of the largest vehicle; the
 * silhouette stands in front of them, and a rectangular zone frames it all.
 * Behind the vehicles, across a gap, the trailers: each one in line behind a vehicle
 * that can tow it, coupler toward it, so backing straight up couples them. Behind the trailers, the tracked
 * vehicles' own row.
 */
export interface SpawnLayout {
  slotWidth: number
  slotLength: number
  /** Every vehicle's slot, wheeled then tracked. */
  slots: SpawnSlot[]
  /** Trailer slots are as wide as the vehicle slots, as long as the longest trailer. */
  trailerSlotLength: number
  trailerSlots: TrailerSlot[]
  silhouette: PlanarOffset
  zone: { center: PlanarOffset; halfWidth: number; halfLength: number }
  /** Distance from the spawn point to the zone's farthest corner: the ground to keep flat. */
  radius: number
}

/** Plan-view extent of a vehicle (body and wheels), in chassis space. */
export const footprint = (spec: VehicleSpec): { halfWidth: number; minZ: number; maxZ: number } => {
  const { min, max } = bodyBounds(spec)
  const first = spec.axles[0]!.z
  const last = spec.axles[spec.axles.length - 1]!.z
  return {
    halfWidth: Math.max(max.x, -min.x, spec.track / 2 + spec.wheelWidth / 2),
    minZ: Math.min(min.z, first - spec.wheelRadius),
    maxZ: Math.max(max.z, last + spec.wheelRadius),
  }
}

export const buildSpawnLayout = (ids: readonly VehicleId[] = VEHICLE_IDS): SpawnLayout => {
  const prints = ids.map((id) => footprint(VEHICLES[id].spec))
  const slotWidth = Math.max(...prints.map((p) => 2 * p.halfWidth)) + 2 * SLOT_MARGIN
  const slotLength = Math.max(...prints.map((p) => p.maxZ - p.minZ)) + 2 * SLOT_MARGIN
  const wheeled = ids.filter((id) => VEHICLES[id].spec.kind !== 'tracked')
  const tracked = ids.filter((id) => VEHICLES[id].spec.kind === 'tracked')
  const row = (rowIds: VehicleId[], z: number): SpawnSlot[] =>
    rowIds.map((id, i) => {
      const p = prints[ids.indexOf(id)]!
      const center = { x: (i - (rowIds.length - 1) / 2) * slotWidth, z }
      return { id, center, chassis: { x: center.x, z: center.z - (p.minZ + p.maxZ) / 2 } }
    })
  const slots = row(wheeled, 0)
  const trailerIds = TRAILER_IDS.filter((t) => ids.includes(TRAILER_BEHIND[t]))
  const trailerPrints = trailerIds.map((t) => footprint(TRAILERS[t].spec))
  const trailerSlotLength = trailerPrints.length ? Math.max(...trailerPrints.map((p) => p.maxZ - p.minZ)) + 2 * SLOT_MARGIN : 0
  const trailerZ = slotLength / 2 + TRAILER_GAP + trailerSlotLength / 2
  const trailerSlots = trailerIds.map((id, i) => {
    const p = trailerPrints[i]!
    const x = slots.find((s) => s.id === TRAILER_BEHIND[id])!.center.x
    return { id, center: { x, z: trailerZ }, chassis: { x, z: trailerZ - (p.minZ + p.maxZ) / 2 } }
  })
  const trailerBack = trailerSlots.length ? trailerZ + trailerSlotLength / 2 : slotLength / 2
  const trackedZ = wheeled.length ? trailerBack + TRACKED_GAP + slotLength / 2 : 0
  slots.push(...row(tracked, trackedZ))
  const silhouette = { x: 0, z: -slotLength / 2 - SILHOUETTE_GAP }
  const front = silhouette.z - ZONE_MARGIN
  const back = (tracked.length ? trackedZ + slotLength / 2 : trailerBack) + ZONE_MARGIN
  const halfWidth = (Math.max(wheeled.length, tracked.length) * slotWidth) / 2 + ZONE_MARGIN
  const halfLength = (back - front) / 2
  return {
    slotWidth,
    slotLength,
    slots,
    trailerSlotLength,
    trailerSlots,
    silhouette,
    zone: { center: { x: 0, z: (front + back) / 2 }, halfWidth, halfLength },
    radius: Math.hypot(halfWidth, Math.max(-front, back)),
  }
}

/** The fleet's layout, shared by the maps, the vehicles and the markers. */
export const FLEET_SPAWN = buildSpawnLayout()

export const trailerSlot = (id: TrailerId): TrailerSlot => {
  const slot = FLEET_SPAWN.trailerSlots.find((s) => s.id === id)
  if (!slot) throw new Error(`No spawn slot for ${id}`)
  return slot
}

export const spawnSlot = (id: VehicleId): SpawnSlot => {
  const slot = FLEET_SPAWN.slots.find((s) => s.id === id)
  if (!slot) throw new Error(`No spawn slot for ${id}`)
  return slot
}
