import type { Vec3 } from '@/game/core/math'

export interface Quat {
  x: number
  y: number
  z: number
  w: number
}

/** Rotates `v` by unit quaternion `q`. */
export const rotate = (q: Quat, v: Vec3): Vec3 => {
  // t = 2 · (q.xyz × v); v' = v + w·t + q.xyz × t
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

/** Transforms a body-space point to world space. */
export const toWorld = (position: Vec3, q: Quat, local: Vec3): Vec3 => {
  const r = rotate(q, local)
  return { x: position.x + r.x, y: position.y + r.y, z: position.z + r.z }
}

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z

/** World direction of the chassis forward axis (-Z) for rotation `q`. */
export const rotateForward = (q: Quat): Vec3 => rotate(q, { x: 0, y: 0, z: -1 })

/** Heading of the chassis forward axis on the XZ plane, same convention as camera yaw (0 = -Z). */
export const headingOf = (q: Quat): number => {
  const f = rotateForward(q)
  return Math.atan2(-f.x, -f.z)
}

/** Quaternion for a rotation of `yaw` around +Y. */
export const yawQuat = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })

export interface Attitude {
  /** Nose-up angle relative to the horizon, in radians. */
  pitch: number
  /** Right-side-up angle relative to the horizon, in radians (positive leans left). */
  roll: number
}

export const attitudeOf = (q: Quat): Attitude => {
  const f = rotateForward(q)
  const r = rotate(q, { x: 1, y: 0, z: 0 })
  return { pitch: Math.asin(Math.max(-1, Math.min(1, f.y))), roll: Math.asin(Math.max(-1, Math.min(1, r.y))) }
}

/** Slope grade in percent for an angle (100% = 45°). */
export const gradePercent = (angle: number): number => Math.tan(angle) * 100

/** Roll of `child` relative to `parent` around the parent's Z axis, in radians (positive right side up). */
export const relativeRoll = (parent: Quat, child: Quat): number => {
  // conj(parent) · child
  const w = parent.w * child.w + parent.x * child.x + parent.y * child.y + parent.z * child.z
  const z = parent.w * child.z - parent.z * child.w - parent.x * child.y + parent.y * child.x
  return 2 * Math.atan2(z, w)
}

/** Quaternion product `a · b` (apply `b`, then `a`). */
export const mulQuat = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
})
