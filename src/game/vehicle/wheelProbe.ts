import type { Collider, ConvexPolyhedron, Cuboid, Cylinder, Ray, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { WHEEL_QUERY_GROUPS } from '@/game/physics/groups'
import { mulQuat, rotate, type Quat } from './attitude'

import type { WheelColliderApi } from './wheelColliders'
/** The Rapier classes this module instantiates, injected so it never initializes the WASM itself. */
export interface WheelProbeApi extends WheelColliderApi {
  Cuboid: typeof Cuboid
  Cylinder: typeof Cylinder
  ConvexPolyhedron: typeof ConvexPolyhedron
  Ray: typeof Ray
}

/** Quarter turn around Z: Rapier cylinders stand along Y, wheels spin around X. */
const WHEEL_AXIS = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }
/** Contact width relative to the tire width: keeps the sidewalls off walls the tread clears. */
const WIDTH_RATIO = 0.8
/** Largest correction of a sweep's stopping distance (Rapier stops up to ~2 cm early). */
const MAX_REFINE = 0.05
/**
 * Tire overlap rays. Tread: from the hub (mid plane and both sidewall planes) fore and aft, at these
 * elevations (sines) above the horizontal; lower edges are the sweeps' business. Sidewalls: from
 * these points of the wheel disc (forward, up, in radii), out along the axle both ways.
 */
const TREAD_ELEVATIONS = [-0.25, 0.25, 0.7]
const SIDE_POINTS = [
  [0, 0],
  [0.6, 0.3],
  [-0.6, 0.3],
] as const
/**
 * Below this (in radii under the hub) the guard ignores obstacles (see `guardTire`): the box that
 * gates the rays covers the tire from there up, so plain ground under it never costs a ray.
 */
const GATE_BOTTOM = 0.3
/** `QueryFilterFlags.ONLY_FIXED`: the static world (the class is not injected). */
const ONLY_FIXED = 6
const UP = { x: 0, y: 1, z: 0 }

/** The tire overlapping the static world: deepest contact. */
export interface TireOverlap {
  /** Contact point on the obstacle, world space. */
  point: Vec3
  /** From the obstacle toward the tire, world space. */
  normal: Vec3
  depth: number
}

export interface WheelHit {
  /** Distance traveled along the cast direction before touching. */
  distance: number
  /** Contact point on the ground, world space. */
  point: Vec3
  /** Ground normal at the contact, world space (from the ground toward the hub). */
  normal: Vec3
  /** The ground's body when it can move (a carrier's deck): the tire grips relative to it. Null on the static world. */
  body: RigidBody | null
}

/** Most moving colliders a sweep passes through from its start (see `WheelProbe.cast`). */
const MAX_SKIPPED = 3

/** The body a hit collider belongs to, when it can move; null on the static world. */
const movingBody = (collider: { parent(): RigidBody | null }): RigidBody | null => {
  const b = collider.parent()
  return b && !b.isFixed() ? b : null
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
  private readonly halfWidth: number
  /** Upper part of the tire, in the wheel frame: nothing there, no overlap to look for. */
  private readonly gate: Cuboid
  private gateHit = false
  /** Colliders a sweep started inside of and passes through (see `cast`). */
  private readonly skipped: Collider[] = []
  private readonly notSkipped = (c: Collider): boolean => !this.skipped.includes(c)
  private deepest: TireOverlap | null = null

  constructor(
    private readonly world: World,
    rapier: WheelProbeApi,
    readonly radius: number,
    width: number,
  ) {
    this.shape = new rapier.Cylinder((width * WIDTH_RATIO) / 2, radius)
    this.halfWidth = width / 2
    this.gate = new rapier.Cuboid(width / 2, (radius * (1 + GATE_BOTTOM)) / 2, radius)
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })
  }

  /**
   * Casts from `start` (hub position) along unit `dir` over `maxDistance`.
   * `carrier` is the rotation of the body carrying the wheel, `steer` its angle (positive right).
   */
  cast(start: Vec3, dir: Vec3, maxDistance: number, carrier: Quat, steer: number, exclude: RigidBody): WheelHit | null {
    const yaw = { x: 0, y: Math.sin(-steer / 2), z: 0, w: Math.cos(-steer / 2) }
    const rot = mulQuat(mulQuat(carrier, yaw), WHEEL_AXIS)
    let hit = this.world.castShape(start, rot, dir, this.shape, 0, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude)
    // Started inside something that moves (a load riding on a carrier's deck, over the carrier's own
    // wheels): it is above the tread, not under it. Swept again past it, down to the ground.
    this.skipped.length = 0
    while (hit && hit.time_of_impact <= 1e-4 && movingBody(hit.collider) && this.skipped.length < MAX_SKIPPED) {
      this.skipped.push(hit.collider)
      hit = this.world.castShape(start, rot, dir, this.shape, 0, maxDistance, true, undefined, WHEEL_QUERY_GROUPS, undefined, exclude, this.notSkipped)
    }
    // Started inside something (a wall above the wheel's reach): no usable contact, the body meets it.
    if (!hit || hit.time_of_impact <= 1e-4) return null
    const point = { ...hit.witness1 }
    return {
      distance: this.exactDistance(start, dir, point, wheelAxis(carrier, steer), hit.time_of_impact),
      point,
      normal: { ...hit.normal1 },
      body: movingBody(hit.collider),
    }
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
   * Deepest overlap of the tire at `hub` with the static world, or null. The sweeps only look along
   * the suspension axis: a face beside or ahead of the tire, or one too tall for them, is found here.
   * Short rays across the tire rather than a shape query: on a triangle mesh (the lab blocks, the
   * terrain) that gives a single contact with whichever triangle, often the top one, not the face.
   */
  overlap(hub: Vec3, carrier: Quat, steer: number, exclude: RigidBody): TireOverlap | null {
    const up = rotate(carrier, UP)
    const axis = wheelAxis(carrier, steer)
    const heading = rotate(carrier, { x: Math.sin(steer), y: 0, z: -Math.cos(steer) })
    const r = this.radius
    const w = this.halfWidth
    this.deepest = null
    // One box query first: on open ground (the usual case) it spares the two dozen rays.
    const lift = (r * (1 - GATE_BOTTOM)) / 2
    const center = { x: hub.x + up.x * lift, y: hub.y + up.y * lift, z: hub.z + up.z * lift }
    const yaw = { x: 0, y: Math.sin(-steer / 2), z: 0, w: Math.cos(-steer / 2) }
    this.gateHit = false
    this.world.intersectionsWithShape(center, mulQuat(carrier, yaw), this.gate, this.onGate, ONLY_FIXED, WHEEL_QUERY_GROUPS, undefined, exclude)
    if (!this.gateHit) return null
    for (let k = -1; k <= 1; k++) {
      const o = { x: hub.x + axis.x * k * w, y: hub.y + axis.y * k * w, z: hub.z + axis.z * k * w }
      for (const e of TREAD_ELEVATIONS) {
        const c = Math.sqrt(1 - e * e)
        for (const side of [-1, 1]) {
          const f = side * c
          this.probe(o, { x: heading.x * f + up.x * e, y: heading.y * f + up.y * e, z: heading.z * f + up.z * e }, r, exclude)
        }
      }
    }
    for (const [f, u] of SIDE_POINTS) {
      const o = { x: hub.x + (heading.x * f + up.x * u) * r, y: hub.y + (heading.y * f + up.y * u) * r, z: hub.z + (heading.z * f + up.z * u) * r }
      for (const side of [-1, 1]) this.probe(o, { x: axis.x * side, y: axis.y * side, z: axis.z * side }, w, exclude)
    }
    return this.deepest
  }

  private readonly onGate = (): boolean => {
    this.gateHit = true
    return false
  }

  /** One overlap ray from inside the tire to its surface: keeps the deepest face it crosses. */
  private probe(origin: Vec3, dir: Vec3, length: number, exclude: RigidBody): void {
    this.ray.origin = origin
    this.ray.dir = dir
    const hit = this.world.castRayAndGetNormal(this.ray, length, true, ONLY_FIXED, WHEEL_QUERY_GROUPS, undefined, exclude)
    if (!hit) return
    let n = hit.normal
    let along = n.x * dir.x + n.y * dir.y + n.z * dir.z
    // Facing the ray: a mesh triangle may be met from its back.
    if (along > 0) {
      n = { x: -n.x, y: -n.y, z: -n.z }
      along = -along
    }
    const depth = (length - hit.timeOfImpact) * -along
    if (this.deepest && depth <= this.deepest.depth) return
    const t = hit.timeOfImpact
    this.deepest = { point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t }, normal: { x: n.x, y: n.y, z: n.z }, depth }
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
    return { distance: t, point: { x: hub.x + dir.x * t, y: hub.y + dir.y * t, z: hub.z + dir.z * t }, normal: { ...hit.normal }, body: movingBody(hit.collider) }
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
