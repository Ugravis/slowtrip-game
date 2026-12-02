import type { RigidBody } from '@dimforge/rapier3d-compat'
import { dot, rotate } from './attitude'

/** Roll left alone, in radians (about 4°): the assist never shows in ordinary driving. */
const FREE_ROLL = 0.07
/** Damping of the roll rate while assisted, per second. */
const ROLL_DAMPING = 12

const UP = { x: 0, y: 1, z: 0 }
const FORWARD = { x: 0, y: 0, z: -1 }

/**
 * Arcade roll assist: past `FREE_ROLL`, a torque about the chassis' forward axis pulls the body back
 * upright (`stiffness`, 1/s², per radian beyond it) and damps its roll rate. Neither the steering nor
 * the speed is touched: a loaded semitrailer train leans and slides in a turn taken too fast, it does
 * not tip over. Call once per physics step.
 */
export const assistRoll = (body: RigidBody, stiffness: number, dt: number): void => {
  const q = body.rotation()
  const up = rotate(q, UP)
  const forward = rotate(q, FORWARD)
  // up × vertical, along `forward`: the sine of the roll, signed so that turning about `forward` by it
  // brings the body's up toward the vertical.
  const toUpright = -up.z * forward.x + up.x * forward.z
  const roll = Math.asin(Math.max(-1, Math.min(1, toUpright)))
  const excess = Math.abs(roll) - FREE_ROLL
  if (excess <= 0) return
  const rate = dot(body.angvel(), forward)
  const inertia = body.principalInertia().z
  const torque = inertia * (stiffness * excess * Math.sign(roll) - ROLL_DAMPING * rate) * dt
  body.applyTorqueImpulse({ x: forward.x * torque, y: forward.y * torque, z: forward.z * torque }, true)
}
