import type { Vec3 } from '@/game/core/math'
import type { VehicleSpec } from '@/game/vehicle'

/** Where a vehicle stands: chassis origin and heading (0 faces -Z). */
export interface VehiclePose {
  position: Vec3
  heading: number
}

/** Chassis-space bounding box of the body, as `bodyBounds` returns it. */
export interface Bounds {
  min: Vec3
  max: Vec3
}

/** Horizontal distance from the body's outline within which E gets in, in meters. */
export const ENTER_REACH = 1.6
/** Gap left between the body and the walker when getting out, in meters. */
const EXIT_GAP = 0.55

/** World XZ point to chassis space (x right, z rear), ignoring pitch and roll. */
const toLocal = (pose: VehiclePose, x: number, z: number): { x: number; z: number } => {
  const dx = x - pose.position.x
  const dz = z - pose.position.z
  const c = Math.cos(pose.heading)
  const s = Math.sin(pose.heading)
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

/** Chassis-space XZ point to world, ignoring pitch and roll. */
export const toWorld = (pose: VehiclePose, x: number, z: number): { x: number; z: number } => {
  const c = Math.cos(pose.heading)
  const s = Math.sin(pose.heading)
  return { x: pose.position.x + x * c + z * s, z: pose.position.z - x * s + z * c }
}

/** Horizontal distance from a world point to the body's footprint; 0 inside it. */
export const distanceToBody = (pose: VehiclePose, bounds: Bounds, x: number, z: number): number => {
  const l = toLocal(pose, x, z)
  const dx = Math.max(bounds.min.x - l.x, 0, l.x - bounds.max.x)
  const dz = Math.max(bounds.min.z - l.z, 0, l.z - bounds.max.z)
  return Math.hypot(dx, dz)
}

/** The closest vehicle within reach of a world point, or null. */
export const nearestInReach = <Id>(
  candidates: readonly { id: Id; pose: VehiclePose; bounds: Bounds }[],
  x: number,
  z: number,
  reach = ENTER_REACH,
): Id | null => {
  let best: Id | null = null
  let bestDistance = reach
  for (const c of candidates) {
    const d = distanceToBody(c.pose, c.bounds, x, z)
    if (d <= bestDistance) {
      best = c.id
      bestDistance = d
    }
  }
  return best
}

/** Driver's eye in chassis space: left side of the cab (second body volume), near its top. */
export const driverEye = (spec: VehicleSpec): Vec3 => {
  const cab = spec.body[1] ?? spec.body[0]!
  const { center: c, halfExtents: h } = cab
  return { x: c.x - h.x * 0.45, y: c.y + h.y * 0.45, z: c.z + h.z * 0.15 }
}

/**
 * Where to stand after getting out, in order of preference (world XZ): driver's
 * door, passenger's door, behind, in front. The caller keeps the first free one.
 */
export const exitSpots = (pose: VehiclePose, bounds: Bounds, eye: Vec3): { x: number; z: number }[] => [
  toWorld(pose, bounds.min.x - EXIT_GAP, eye.z),
  toWorld(pose, bounds.max.x + EXIT_GAP, eye.z),
  toWorld(pose, 0, bounds.max.z + EXIT_GAP),
  toWorld(pose, 0, bounds.min.z - EXIT_GAP),
]
