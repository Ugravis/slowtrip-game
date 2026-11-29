import type { Cylinder, Ray, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { WHEEL_QUERY_GROUPS } from '@/game/physics/groups'
import { mulQuat, rotate, type Quat } from './attitude'

/** The Rapier classes this module instantiates, injected so it never initializes the WASM itself. */
export interface WheelProbeApi {
  Cylinder: typeof Cylinder
  Ray: typeof Ray
}

/** Quarter turn around Z: Rapier cylinders stand along Y, wheels spin around X. */
const WHEEL_AXIS = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }
/** Contact width relative to the tire width: keeps the sidewalls off walls the tread clears. */
const WIDTH_RATIO = 0.8
/** Largest correction of a sweep's stopping distance (Rapier stops up to ~2 cm early). */
const MAX_REFINE = 0.05

export interface WheelHit {
  /** Distance traveled along the cast direction before touching. */
  distance: number
  /** Contact point on the ground, world space. */
  point: Vec3
  /** Ground normal at the contact, world space (from the ground toward the hub). */
  normal: Vec3
}

/**
 * Sweeps the wheel (a cylinder, steered with the carrier) along the suspension
 * axis. Unlike a ray, the round tread meets a step edge before the hub is above
 * it: the wheel rolls up the edge instead of popping onto it, and the contact
 * normal tilts back so the edge pushes the wheel away.
 */
export class WheelProbe {
  private readonly shape: Cylinder
  private readonly ray: Ray

  constructor(
    private readonly world: World,
    rapier: WheelProbeApi,
    readonly radius: number,
    width: number,
  ) {
    this.shape = new rapier.Cylinder((width * WIDTH_RATIO) / 2, radius)
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  }

  /**
   * Casts from `start` (hub position) along unit `dir` over `maxDistance`.
   * `carrier` is the rotation of the body carrying the wheel, `steer` its angle (positive right).
   */
  cast(start: Vec3, dir: Vec3, maxDistance: number, carrier: Quat, steer: number, exclude: RigidBody): WheelHit | null {
    const yaw = { x: 0, y: Math.sin(-steer / 2), z: 0, w: Math.cos(-steer / 2) }
    const rot = mulQuat(mulQuat(carrier, yaw), WHEEL_AXIS)
    const hit = this.world.castShape(start, rot, dir, this.shape, 0, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude)
    // Started inside something (a wall above the wheel's reach): no usable contact, the body meets it.
    if (!hit || hit.time_of_impact <= 1e-4) return null
    const point = { ...hit.witness1 }
    return { distance: this.exactDistance(start, dir, point, wheelAxis(carrier, steer), hit.time_of_impact), point, normal: { ...hit.normal1 } }
  }

  /**
   * Rapier stops a sweep early, by up to ~2 cm and differently for every pose: springs would read
   * that as motion. The contact point itself is exact, so place the hub where the tread circle
   * first reaches it: |(start + dir·t − point)| = radius in the wheel plane, smallest t.
   */
  private exactDistance(start: Vec3, dir: Vec3, point: Vec3, axis: Vec3, fallback: number): number {
    const ux = start.x - point.x
    const uy = start.y - point.y
    const uz = start.z - point.z
    const ua = ux * axis.x + uy * axis.y + uz * axis.z
    const va = dir.x * axis.x + dir.y * axis.y + dir.z * axis.z
    const u = { x: ux - ua * axis.x, y: uy - ua * axis.y, z: uz - ua * axis.z }
    const v = { x: dir.x - va * axis.x, y: dir.y - va * axis.y, z: dir.z - va * axis.z }
    const vv = v.x * v.x + v.y * v.y + v.z * v.z
    const uv = u.x * v.x + u.y * v.y + u.z * v.z
    const uu = u.x * u.x + u.y * u.y + u.z * u.z
    const disc = uv * uv - vv * (uu - this.radius * this.radius)
    if (vv < 1e-9 || disc < 0) return fallback
    const t = (-uv - Math.sqrt(disc)) / vv
    // Only a refinement: never move the hub by more than the sweep's own slack.
    return Math.abs(t - fallback) < MAX_REFINE ? t : fallback
  }

  /**
   * Ground straight under the hub (a ray along unit `dir`): the support a sweep misses when the
   * first thing it meets is an edge in front of the wheel.
   */
  floor(hub: Vec3, dir: Vec3, maxDistance: number, exclude: RigidBody): WheelHit | null {
    this.ray.origin = hub
    this.ray.dir = dir
    const hit = this.world.castRayAndGetNormal(this.ray, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude)
    if (!hit) return null
    const t = hit.timeOfImpact
    return { distance: t, point: { x: hub.x + dir.x * t, y: hub.y + dir.y * t, z: hub.z + dir.z * t }, normal: { ...hit.normal } }
  }
}

export interface PlaneContact {
  /** Contact point moved into the wheel's middle plane. */
  point: Vec3
  /** From the contact toward the hub, in the wheel plane. */
  normal: Vec3
  /** Hub to contact distance, in the wheel plane. */
  distance: number
}

/**
 * Contact rebuilt in the wheel's middle plane (lateral offset removed): the sweep
 * touches flat ground anywhere across the tread, and that offset would twist the
 * axle. The normal is exact for edges and flat ground alike.
 * `axis` is the wheel spin axis. Falls back to `fallback` when degenerate.
 */
export const wheelPlaneContact = (hub: Vec3, point: Vec3, axis: Vec3, fallback: Vec3): PlaneContact => {
  let x = hub.x - point.x
  let y = hub.y - point.y
  let z = hub.z - point.z
  const a = x * axis.x + y * axis.y + z * axis.z
  x -= a * axis.x
  y -= a * axis.y
  z -= a * axis.z
  const p = { x: hub.x - x, y: hub.y - y, z: hub.z - z }
  const d = Math.hypot(x, y, z)
  if (d < 1e-4) return { point: p, normal: fallback, distance: 0 }
  // May point down: an edge above a squashed tire's hub pushes it down and back, never up.
  return { point: p, normal: { x: x / d, y: y / d, z: z / d }, distance: d }
}

/** Tolerance for a sweep contact to count as lying on the floor's plane, in meters. */
const PLANE_TOLERANCE = 0.03

/** True when `point` lies on the plane of the floor hit (flat ground or an even slope). */
export const onPlane = (point: Vec3, floor: WheelHit): boolean =>
  Math.abs((point.x - floor.point.x) * floor.normal.x + (point.y - floor.point.y) * floor.normal.y + (point.z - floor.point.z) * floor.normal.z) <
  PLANE_TOLERANCE

/**
 * Distance along unit `dir` from `origin` to where a hub sits `radius` off the floor's plane:
 * exact, on slopes too (a ray length minus the radius is not). Null if the plane is edge-on.
 */
export const restOnPlane = (origin: Vec3, dir: Vec3, floor: WheelHit, radius: number): number | null => {
  const n = floor.normal
  const along = dir.x * n.x + dir.y * n.y + dir.z * n.z
  if (along > -0.1) return null
  const height = (origin.x - floor.point.x) * n.x + (origin.y - floor.point.y) * n.y + (origin.z - floor.point.z) * n.z
  return (radius - height) / along
}

/** Wheel spin axis in world space for a carrier rotation and steering angle. */
export const wheelAxis = (carrier: Quat, steer: number): Vec3 => rotate(carrier, { x: Math.cos(steer), y: 0, z: Math.sin(steer) })
