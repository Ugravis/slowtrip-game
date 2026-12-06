import type { Vec3 } from '@/game/core/math'

/** A hinge pin along its frame's X axis, through (y, z); `radius` is the pin's, drawn. */
export interface HingeX {
  y: number
  z: number
  radius: number
}

/**
 * `p` turned `angle` radians about the hinge's axis, into `out` (may be `p`). Positive lifts what lies ahead of
 * the hinge (-Z), as three.js' +X rotation.
 */
export const turnAboutX = (hinge: { y: number; z: number }, angle: number, p: Vec3, out: Vec3): Vec3 => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dy = p.y - hinge.y
  const dz = p.z - hinge.z
  out.x = p.x
  out.y = hinge.y + dy * cos - dz * sin
  out.z = hinge.z + dy * sin + dz * cos
  return out
}
