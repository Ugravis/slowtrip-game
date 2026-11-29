import { bodyBounds, VEHICLES, VEHICLE_IDS, type VehicleId, type VehicleSpec } from './vehicleConfig'

/** Clearance around the largest vehicle inside its parking slot, per side, in meters. */
const SLOT_MARGIN = 0.75
/** Distance from the slots' front line to the silhouette, in meters. */
const SILHOUETTE_GAP = 3
/** Zone border around the slots and the silhouette, in meters. */
const ZONE_MARGIN = 1.5

/** Offset from the map spawn point, on the ground plane. */
export interface PlanarOffset {
  x: number
  z: number
}

export interface SpawnSlot {
  id: VehicleId
  /** Slot center. */
  center: PlanarOffset
  /** Chassis origin that centers the vehicle's footprint in the slot, facing -Z. */
  chassis: PlanarOffset
}

/**
 * Parking layout around the map spawn point: one slot per vehicle, side by side
 * and facing north (-Z), every slot the size of the largest vehicle; the
 * silhouette stands in front of them, and a rectangular zone frames it all.
 */
export interface SpawnLayout {
  slotWidth: number
  slotLength: number
  slots: SpawnSlot[]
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
  const slots = ids.map((id, i) => {
    const p = prints[i]!
    const center = { x: (i - (ids.length - 1) / 2) * slotWidth, z: 0 }
    return { id, center, chassis: { x: center.x, z: center.z - (p.minZ + p.maxZ) / 2 } }
  })
  const silhouette = { x: 0, z: -slotLength / 2 - SILHOUETTE_GAP }
  const front = silhouette.z - ZONE_MARGIN
  const back = slotLength / 2 + ZONE_MARGIN
  const halfWidth = (ids.length * slotWidth) / 2 + ZONE_MARGIN
  const halfLength = (back - front) / 2
  return {
    slotWidth,
    slotLength,
    slots,
    silhouette,
    zone: { center: { x: 0, z: (front + back) / 2 }, halfWidth, halfLength },
    radius: Math.hypot(halfWidth, Math.max(-front, back)),
  }
}

/** The fleet's layout, shared by the maps, the vehicles and the markers. */
export const FLEET_SPAWN = buildSpawnLayout()

export const spawnSlot = (id: VehicleId): SpawnSlot => {
  const slot = FLEET_SPAWN.slots.find((s) => s.id === id)
  if (!slot) throw new Error(`No spawn slot for ${id}`)
  return slot
}
