import type { Quat, Vec3 } from '@/game/core/math'
import { headingOf, mulQuat, rotate, yawQuat } from '@/game/vehicle/attitude'

export interface Pose {
  p: Vec3
  q: Quat
}

/**
 * Moves a body, as it stands in the world, onto the garage's showroom floor: its chassis over the
 * origin, facing -Z, the floor (`groundY`, world height) at y = 0. Pitch and roll on its springs are
 * kept: the wheels stay on the floor. Apply the same mapping to every part of the body (chassis, axles).
 */
export const showroomMapping = (chassis: Pose, groundY: number): ((world: Pose) => Pose) => {
  const unyaw = yawQuat(-headingOf(chassis.q))
  const { x: cx, z: cz } = chassis.p
  return ({ p, q }) => {
    const r = rotate(unyaw, { x: p.x - cx, y: 0, z: p.z - cz })
    return { p: { x: r.x, y: p.y - groundY, z: r.z }, q: mulQuat(unyaw, q) }
  }
}

/** Floor under a body: its lowest hub (world height) less the wheel radius. */
export const groundUnder = (hubHeights: readonly number[], wheelRadius: number): number => Math.min(...hubHeights) - wheelRadius
