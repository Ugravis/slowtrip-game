import { clamp, type Quat, type Vec3 } from '@/game/core/math'
import { mulQuat, rotate, toWorld } from '@/game/vehicle/attitude'
import { couplingGap, type CouplerKind } from './hitch'

export interface Pose {
  position: Vec3
  rotation: Quat
}

/**
 * Pose of a trailer with its coupler (`coupler`, chassis space) brought onto `target` (world): pitched
 * about the line through `pivot` (chassis space, its axle center) so the coupler reaches the target's
 * height with the wheels left on the ground, then slid across the ground. The driver backs up to within
 * reach (see `couplingGap`); this closes the last gap when coupling, without the joint yanking the bodies.
 */
/**
 * Eye height of an adjustable drawbar for a hitch at `target` (world): how far (m) to set it from its
 * built height `coupler` (chassis space) for the trailer to ride level, within `range`. `pivot`: the
 * axle line (chassis space) the trailer stands on.
 */
export const drawbarSetting = (pose: Pose, coupler: Vec3, pivot: Vec3, target: Vec3, range: number): number => {
  if (range <= 0) return 0
  const p = toWorld(pose.position, pose.rotation, pivot)
  // The eye's height with the trailer level on its wheels.
  const level = p.y + coupler.y - pivot.y
  return clamp(target.y - level, -range, range)
}

export const alignToHitch = (pose: Pose, coupler: Vec3, pivot: Vec3, target: Vec3): Pose => {
  const c = toWorld(pose.position, pose.rotation, coupler)
  const p = toWorld(pose.position, pose.rotation, pivot)
  const arm = { x: c.x - p.x, y: c.y - p.y, z: c.z - p.z }
  const length = Math.hypot(arm.x, arm.y, arm.z)
  // Elevation of the coupler seen from the pivot, now and wanted: turning about the trailer's right
  // axis (+X) by a positive angle lifts a point ahead of the pivot (-Z).
  const now = Math.asin(clamp(arm.y / length, -1, 1))
  const wanted = Math.asin(clamp((target.y - p.y) / length, -1, 1))
  const half = (wanted - now) / 2
  const right = rotate(pose.rotation, { x: 1, y: 0, z: 0 })
  const s = Math.sin(half)
  const pitch = { x: right.x * s, y: right.y * s, z: right.z * s, w: Math.cos(half) }
  const rotation = mulQuat(pitch, pose.rotation)
  const offset = rotate(pitch, { x: pose.position.x - p.x, y: pose.position.y - p.y, z: pose.position.z - p.z })
  const position = { x: p.x + offset.x, y: p.y + offset.y, z: p.z + offset.z }
  const moved = toWorld(position, rotation, coupler)
  position.x += target.x - moved.x
  position.y += target.y - moved.y
  position.z += target.z - moved.z
  return { position, rotation }
}

/** A trailer as the coupling search sees it: its coupler (world) and kind, and whether it is free. */
export interface CouplerCandidate<Id> {
  id: Id
  kind: CouplerKind
  point: Vec3
  free: boolean
  /** Height-adjustable drawbar's range, in meters (see `CouplerSpec.drawbarRange`). */
  drawbarRange?: number
}

/**
 * The free trailer whose coupler is nearest the hitch, among those `fits` accepts and in reach; null
 * when none. `hitchPointFor` gives the hitch's world point for a coupler kind (an adjustable saddle's
 * height depends on it).
 */
export const nearestCoupler = <Id>(
  candidates: readonly CouplerCandidate<Id>[],
  fits: (kind: CouplerKind) => boolean,
  hitchPointFor: (kind: CouplerKind) => Vec3,
): Id | null => {
  let best: Id | null = null
  let bestGap = Infinity
  for (const c of candidates) {
    if (!c.free || !fits(c.kind)) continue
    const gap = couplingGap(hitchPointFor(c.kind), c.point, c.kind, c.drawbarRange)
    if (gap < bestGap) {
      bestGap = gap
      best = c.id
    }
  }
  return best
}

/** Below this speed (m/s) the towing vehicle counts as stopped: the trailer may be uncoupled. */
export const STOPPED_SPEED = 0.3

export const canUncouple = (forwardSpeed: number): boolean => Math.abs(forwardSpeed) < STOPPED_SPEED

/** Coupling is offered below this speed (m/s): backing up to the trailer, not driving past it. */
export const COUPLING_SPEED = 1.5

export const canCouple = (forwardSpeed: number): boolean => Math.abs(forwardSpeed) < COUPLING_SPEED

/** Below this speed (m/s) the pedal against the motion selects the other gear instead of braking (see `computeDrive`). */
const BRAKING_SPEED = 0.6

/**
 * Overrun brakes: how hard the trailer brakes (0 to 1) for the towing vehicle's pedal `throttle` at
 * `forwardSpeed` (m/s, + forward): as hard as the pedal pressed against the motion, otherwise not at all.
 */
export const trailerBrake = (throttle: number, forwardSpeed: number): number =>
  Math.abs(forwardSpeed) > BRAKING_SPEED && throttle * forwardSpeed < 0 ? Math.min(1, Math.abs(throttle)) : 0

/**
 * Pedal given to the trailer's own (engineless) simulation for a brake `brake` (0 to 1) at its speed
 * `forwardSpeed`: against its motion, which the drive logic reads as braking.
 */
export const trailerPedal = (brake: number, forwardSpeed: number): number => (brake > 0 ? -Math.sign(forwardSpeed) * brake : 0)
