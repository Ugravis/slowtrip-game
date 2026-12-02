import type { RigidBody } from '@dimforge/rapier3d-compat'
import { dot, rotate } from './attitude'

/** Roll left alone, in radians (about 4°): the assist never shows in ordinary driving. */
const FREE_ROLL = 0.07
/** Damping of the roll rate while assisted, per second. */
const ROLL_DAMPING = 12
/**
 * Cornering (centripetal acceleration, m/s²) over which the assist fades in: below the first, none
 * (a curb, a side slope: gravity alone tips the vehicle, and it falls); past the second, all of it.
 */
const CORNERING_FROM = 1
const CORNERING_TO = 3
/**
 * Most it pushes: this share of the turn's overturning moment (what it carries, times the cornering,
 * times that weight's height). The rest still leans the body: a turn taken far too fast still tips it over.
 */
const SHARE = 0.4

const UP = { x: 0, y: 1, z: 0 }
const FORWARD = { x: 0, y: 0, z: -1 }

/**
 * Arcade roll assist against cornering: while the body turns hard and leans out of the turn past
 * `FREE_ROLL`, a torque about its forward axis pulls it back upright (`stiffness`, 1/s², per radian
 * beyond it) and damps its roll rate, never more than a share of what the turn tips it with (`SHARE`):
 * `mass`, kg, what the body carries (its load, a trailer's weight on its hitch), at `height` m above the
 * ground. A tractor alone gets little help, under a loaded semitrailer much more. Neither the steering
 * nor the speed is touched. Nothing holds a vehicle that tips without turning, off a curb or on a side
 * slope too steep. Call once per physics step.
 */
export const assistRoll = (body: RigidBody, stiffness: number, dt: number, mass: number, height: number): void => {
  // Centripetal acceleration of the turn, world space: yaw rate × velocity.
  const yaw = body.angvel().y
  const v = body.linvel()
  const ax = yaw * v.z
  const az = -yaw * v.x
  const cornering = Math.hypot(ax, az)
  const share = Math.min(1, Math.max(0, (cornering - CORNERING_FROM) / (CORNERING_TO - CORNERING_FROM)))
  if (share === 0) return
  const q = body.rotation()
  const up = rotate(q, UP)
  // Leaning toward the turn's center: the turn holds it, nothing to help.
  if (up.x * ax + up.z * az >= 0) return
  const forward = rotate(q, FORWARD)
  // up × vertical, along `forward`: the sine of the roll, signed so that turning about `forward` by it
  // brings the body's up toward the vertical.
  const toUpright = -up.z * forward.x + up.x * forward.z
  const roll = Math.asin(Math.max(-1, Math.min(1, toUpright)))
  const excess = Math.abs(roll) - FREE_ROLL
  if (excess <= 0) return
  const rate = dot(body.angvel(), forward)
  const inertia = body.principalInertia().z
  const wanted = share * inertia * (stiffness * excess * Math.sign(roll) - ROLL_DAMPING * rate)
  const cap = SHARE * mass * cornering * height
  const torque = Math.max(-cap, Math.min(cap, wanted)) * dt
  body.applyTorqueImpulse({ x: forward.x * torque, y: forward.y * torque, z: forward.z * torque }, true)
}
