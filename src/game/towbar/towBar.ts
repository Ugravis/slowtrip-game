import type RAPIER from '@dimforge/rapier3d-compat'
import type { ImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-compat'
import { clamp, rotateByQuat, type Quat, type Vec3 } from '@/game/core/math'
import type { JointApi } from '@/game/trailer'

/**
 * Rigid A-frame tow bar: its apex on a tow eye of the towing vehicle (a ball), its two feet under the
 * towed vehicle's body on either side of its front or rear tow eye (a hinge across the vehicle). The
 * arms telescope: the bar is set to the gap found when hooked, then holds it, pushing or pulling.
 */

/** Shortest and longest the bar reaches, eye to eye, measured flat. */
export const BAR_MIN = 1
export const BAR_MAX = 2.5
/** Feet of the bar on each side of the towed eye, in meters: under the body, out of sight. */
export const BAR_HALF_SPAN = 0.4
/** Steepest the bar may sit when hooked, rise over run. */
const MAX_SLOPE = 0.5
/** Widest the apex may sit off the towed vehicle's axis, over the run: arms set to different lengths. */
const MAX_SKEW = 0.5
/** Height between the apex and the feet past which the bar comes off, in meters. */
export const BAR_BREAK_RISE = 1.2

/** Face of a vehicle a bar hooks to. */
export type BarEnd = 'front' | 'rear'

/** Outward along the chassis Z axis from face `end`: forward is -Z. */
export const outward = (end: BarEnd): number => (end === 'front' ? -1 : 1)

const inverse: Quat = { x: 0, y: 0, z: 0, w: 1 }
const offset: Vec3 = { x: 0, y: 0, z: 0 }

/** World point `point` in the space of a chassis at `position`, `rotation`, written into `out`. */
export const toChassis = (point: Vec3, position: Vec3, rotation: Quat, out: Vec3): Vec3 => {
  inverse.x = -rotation.x
  inverse.y = -rotation.y
  inverse.z = -rotation.z
  inverse.w = rotation.w
  offset.x = point.x - position.x
  offset.y = point.y - position.y
  offset.z = point.z - position.z
  return rotateByQuat(inverse, offset, out)
}

/**
 * Whether a bar fits between eye `eye` on face `end` of a vehicle and a point `other`, both in that
 * vehicle's chassis space: ahead of the face, within the bar's reach, not too steep nor too far off its axis.
 */
export const barFits = (eye: Vec3, end: BarEnd, other: Vec3): boolean => {
  const run = (other.z - eye.z) * outward(end)
  if (run <= 0) return false
  const dx = other.x - eye.x
  const flat = Math.hypot(dx, run)
  return flat >= BAR_MIN && flat <= BAR_MAX && Math.abs(dx) <= MAX_SKEW * run && Math.abs(other.y - eye.y) <= MAX_SLOPE * flat
}

/**
 * Hooks the bar: the apex `apex`, in the towed chassis' space (where the towing eye stands when hooked),
 * held on towing eye `eye` of `tractor`. Held across and along the towed vehicle, free up and down
 * (the feet's hinge, a few centimeters off a true arc over a bar's rise) and in every rotation (the
 * ball): the towed vehicle swings about the ball like a trailer, its heading set by the bar. The two
 * bodies still collide.
 */
export const createBarJoint = (world: World, rapier: JointApi, towed: RigidBody, apex: Vec3, tractor: RigidBody, eye: Vec3): ImpulseJoint => {
  const { JointData, JointAxesMask } = rapier
  // The joint frame built on axis X has its own Y along the chassis Z (and its Z vertical): LinY holds the run.
  const data = JointData.generic(apex, eye, { x: 1, y: 0, z: 0 }, JointAxesMask.LinX | JointAxesMask.LinY)
  const joint = world.createImpulseJoint(data, towed, tractor, true)
  joint.setContactsEnabled(true)
  return joint
}

/** Arms stop being checked against the tractor's body this far from the apex, where its bumper sits around the eye. */
const APEX_CLEAR = 0.3
/** Fold limits are searched up to this angle, in steps of this, and set this far short of the first touch. */
const FOLD_SEARCH = (120 * Math.PI) / 180
const FOLD_STEP = Math.PI / 180
const FOLD_MARGIN = (8 * Math.PI) / 180

/** A footprint, seen from above, in a chassis' space. */
export interface Footprint {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** A direction in the plane, x and z. */
export interface Flat {
  x: number
  z: number
}

/** Whether the segment (ax, az)-(bx, bz) crosses `box` (Liang-Barsky). */
const crosses = (ax: number, az: number, bx: number, bz: number, box: Footprint): boolean => {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dz = bz - az
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0
    const r = q / p
    if (p < 0) {
      if (r > t1) return false
      if (r > t0) t0 = r
    } else {
      if (r < t0) return false
      if (r < t1) t1 = r
    }
    return true
  }
  return clip(-dx, ax - box.minX) && clip(dx, box.maxX - ax) && clip(-dz, az - box.minZ) && clip(dz, box.maxZ - az) && t0 <= t1
}

/** The hooked geometry, seen from above in the towed chassis' space. */
export interface BarLayout {
  /** The towed eye the feet stand around, and the apex. */
  eye: Vec3
  apex: Vec3
  /** The tractor eye, in the tractor's space, and its footprint. */
  tractorEye: Vec3
  footprint: Footprint
  /** The tractor's X and Z axes in the towed chassis' space when hooked, flattened. */
  axisX: Flat
  axisZ: Flat
}

/** Tractor point `p` (its space) in the towed chassis' plane, the tractor turned `fold` more about the apex than when hooked. */
const tractorToTowed = (l: BarLayout, p: Vec3, fold: number, out: Flat): Flat => {
  const dx = p.x - l.tractorEye.x
  const dz = p.z - l.tractorEye.z
  const x = l.axisX.x * dx + l.axisZ.x * dz
  const z = l.axisX.z * dx + l.axisZ.z * dz
  const c = Math.cos(fold)
  const s = Math.sin(fold)
  out.x = l.apex.x + x * c + z * s
  out.z = l.apex.z - x * s + z * c
  return out
}

/** Towed point (x, z) in the tractor's plane, the tractor turned `fold` more than when hooked. */
const towedToTractor = (l: BarLayout, x: number, z: number, fold: number, out: Flat): Flat => {
  const c = Math.cos(fold)
  const s = Math.sin(fold)
  const rx = x - l.apex.x
  const rz = z - l.apex.z
  // Undo the fold, then the hooked axes (orthonormal: their transpose).
  const ux = rx * c - rz * s
  const uz = rx * s + rz * c
  out.x = l.tractorEye.x + l.axisX.x * ux + l.axisX.z * uz
  out.z = l.tractorEye.z + l.axisZ.x * ux + l.axisZ.z * uz
  return out
}

const pa: Flat = { x: 0, z: 0 }
const pb: Flat = { x: 0, z: 0 }

/** Whether, folded `fold` past the hooked pose, the tractor's footprint crosses an arm (short of the apex). */
const touches = (l: BarLayout, fold: number): boolean => {
  for (const side of [-1, 1]) {
    const fx = l.eye.x + side * BAR_HALF_SPAN
    const fz = l.eye.z
    const len = Math.hypot(l.apex.x - fx, l.apex.z - fz)
    const k = Math.max(0, len - APEX_CLEAR) / (len || 1)
    towedToTractor(l, fx, fz, fold, pa)
    towedToTractor(l, fx + (l.apex.x - fx) * k, fz + (l.apex.z - fz) * k, fold, pb)
    if (crosses(pa.x, pa.z, pb.x, pb.z, l.footprint)) return true
  }
  return false
}

/** How far the tractor may fold each way past the hooked pose before its body meets an arm, + then - (signed); null: never within reach. */
export const foldLimits = (l: BarLayout): [number | null, number | null] => {
  const limit = (sign: number): number | null => {
    for (let a = FOLD_STEP; a <= FOLD_SEARCH; a += FOLD_STEP) if (touches(l, sign * a)) return sign * Math.max(FOLD_STEP, a - FOLD_MARGIN)
    return null
  }
  return [limit(1), limit(-1)]
}

/** A stop: a rope from towed point `foot` to tractor point `inner`, at most `length` long. */
export interface BarStop {
  foot: Vec3
  inner: Vec3
  length: number
}

const at0: Flat = { x: 0, z: 0 }
const atFold: Flat = { x: 0, z: 0 }

/** Tractor stop points run this far along its sides from its eye's face, in meters. */
const SIDE_REACH = [0, 0.8, 1.6]

/**
 * Stops holding the fold within `foldLimits`: folding one way, a point on a side of the tractor swings
 * away from a point of the towed vehicle (a foot, a front corner), so a rope between them, taut at the
 * limit, holds it there; slack otherwise. Of the pairs, the one passing farthest from the apex at the
 * limit: the more leverage, the less the rope gives. Heights as hooked (the bar's rise changes the
 * lengths by a few centimeters). `towedHalfWidth`: the towed body's, at its eye.
 */
export const barStops = (l: BarLayout, tractorOutward: number, towedHalfWidth: number): BarStop[] => {
  const inners: Vec3[] = []
  for (const x of [l.footprint.minX, l.footprint.maxX])
    for (const r of SIDE_REACH) inners.push({ x, y: l.tractorEye.y, z: l.tractorEye.z - tractorOutward * r })
  const feet = [-towedHalfWidth, -BAR_HALF_SPAN, BAR_HALF_SPAN, towedHalfWidth].map((dx) => ({ x: l.eye.x + dx, y: l.eye.y, z: l.eye.z }))
  // The tractor points stand at the apex's height in the towed chassis' space.
  const rise = l.apex.y - l.eye.y
  const out: BarStop[] = []
  for (const fold of foldLimits(l)) {
    if (fold === null) continue
    let lever = 0
    let stop: BarStop | null = null
    for (const inner of inners) {
      tractorToTowed(l, inner, 0, at0)
      tractorToTowed(l, inner, fold, atFold)
      for (const foot of feet) {
        const d0 = Math.hypot(at0.x - foot.x, at0.z - foot.z, rise)
        const dx = atFold.x - foot.x
        const dz = atFold.z - foot.z
        const d1 = Math.hypot(dx, dz, rise)
        // Taut only at the limit: slack all the way from the hooked pose.
        if (d1 - d0 < 0.05) continue
        // Distance from the apex to the rope, seen from above.
        const arm = Math.abs((foot.x - l.apex.x) * dz - (foot.z - l.apex.z) * dx) / (Math.hypot(dx, dz) || 1)
        if (arm > lever) {
          lever = arm
          stop = { foot, inner, length: d1 }
        }
      }
    }
    if (stop) out.push(stop)
  }
  return out
}

/** The stops as rope joints, towed then tractor. */
export const createBarStops = (world: World, rapier: Pick<typeof RAPIER, 'JointData'>, towed: RigidBody, tractor: RigidBody, stops: readonly BarStop[]): ImpulseJoint[] =>
  stops.map((s) => world.createImpulseJoint(rapier.JointData.rope(s.length, s.foot, s.inner), towed, tractor, true))

/** Below this speed (m/s) the towed wheels keep their angle: the motion's direction is noise. */
const STEER_SPEED = 0.5

/**
 * Steering of a vehicle towed on a bar, -1 left to 1 right. Rolling forward, its front wheels trail like
 * casters, along the way the front axle moves (`velocity`, in chassis space at the axle); backing up
 * they would flip over, so they stay straight, as the driver of a flat-towed car would hold them.
 * `last`: the previous command, kept while it barely moves.
 */
export const barSteer = (velocity: Vec3, maxSteer: number, last: number): number => {
  const forward = -velocity.z
  if (Math.hypot(velocity.x, forward) < STEER_SPEED) return last
  if (forward <= 0) return 0
  return clamp(Math.atan2(velocity.x, forward) / maxSteer, -1, 1)
}
