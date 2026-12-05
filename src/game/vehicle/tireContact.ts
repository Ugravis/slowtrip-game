import type { RigidBody, Vector } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { dot, rotate, type Quat } from './attitude'
import { solveGrip } from './suspension'
import type { TireEffect } from './tirePressure'
import type { VehicleTuning } from './vehicleConfig'

const GRAVITY = { x: 0, y: -9.81, z: 0 }

export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })

/**
 * Mass `body` opposes to an impulse along unit `n` at `point`: lower than its mass away from the
 * center of mass, where the impulse also spins it. An impulse meant to stop a point must use it.
 */
export const pointMass = (body: RigidBody, point: Vec3, n: Vec3): number => {
  const c = body.worldCom()
  const r = sub(point, c)
  const rn = { x: r.y * n.z - r.z * n.y, y: r.z * n.x - r.x * n.z, z: r.x * n.y - r.y * n.x }
  const m = body.effectiveWorldInvInertia()
  const ix = m.m11 * rn.x + m.m12 * rn.y + m.m13 * rn.z
  const iy = m.m12 * rn.x + m.m22 * rn.y + m.m23 * rn.z
  const iz = m.m13 * rn.x + m.m23 * rn.y + m.m33 * rn.z
  return 1 / (body.invMass() + rn.x * ix + rn.y * iy + rn.z * iz)
}
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
const normalize = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z)
  return l > 1e-9 ? scale(a, 1 / l) : a
}

/** Fastest a tire overlapping an obstacle is eased back out of it (m/s): no bounce. */
const GUARD_PUSH_SPEED = 0.1
/** Share of the overlap past the slack eased out per step. */
const GUARD_PUSH_OUT = 0.2
/** Overlap normals closer than this to the suspension axis are ground the springs already carry. */
const GUARD_MIN_ACROSS = 0.3
/**
 * An obstacle met lower than this below the hub (in wheel radii, plumb: a pitched body tilts the
 * suspension axis) is an edge the tire rolls up on its springs: the guard leaves it alone. Higher,
 * it is a face the tire can only stop against.
 */
const GUARD_CLIMB = 0.3

/**
 * Keeps a tire from sinking into a face past `slack` (the squash the tire model allows): the chassis
 * stops approaching it across the suspension axis `up`, with its full point mass (a wheel share would
 * let the rest of the vehicle push through), and eases the excess back out. Along `up` the springs
 * carry the wheel, and edges low enough to roll up (see `GUARD_CLIMB`) are left to them.
 */
export const guardTire = (
  chassis: RigidBody,
  overlap: { point: Vec3; normal: Vec3; depth: number },
  hub: Vec3,
  radius: number,
  up: Vec3,
  slack: number,
  dt: number,
): void => {
  const excess = overlap.depth - slack
  if (excess <= 0 || hub.y - overlap.point.y > GUARD_CLIMB * radius) return
  const n = overlap.normal
  const across = sub(n, scale(up, dot(n, up)))
  const k = Math.hypot(across.x, across.y, across.z)
  if (k < GUARD_MIN_ACROSS) return
  const dir = scale(across, 1 / k)
  const target = Math.min((GUARD_PUSH_OUT * excess * k) / dt, GUARD_PUSH_SPEED)
  const vn = dot(chassis.velocityAtPoint(overlap.point as Vector), dir)
  if (vn < target) chassis.applyImpulseAtPoint(scale(dir, (target - vn) * pointMass(chassis, overlap.point, dir)), overlap.point as Vector, true)
}

export interface WheelContact {
  /** Ground point under the wheel and ground normal. */
  point: Vec3
  normal: Vec3
  /** Rotation of the body carrying the wheel (chassis or axle): gives the wheel's heading. */
  carrier: Quat
  /** Steering angle, positive turns right. */
  steer: number
  load: number
  driveForce: number
  brake: number
  /** Contact velocity to aim for instead of zero (standstill hold), world space. */
  hold?: Vec3 | null
  /** Velocity of the ground at the contact when it moves (a carrier's deck), world space: grip is relative to it. */
  ground?: Vec3 | null
  /** Inflation effects on grip and rolling resistance. */
  tire: TireEffect
}

/**
 * Applies one tire's grip to the chassis. Traction acts at the contact patch;
 * the lateral force enters the body at the roll center (`tuning.rollCenter`
 * above the ground), which sets how much the body leans in turns.
 * Returns the wheel's rolling speed, in m/s.
 */
export const applyGrip = (
  chassis: RigidBody,
  c: WheelContact,
  massShare: number,
  tuning: VehicleTuning,
  dt: number,
): number => {
  const n = c.normal
  const heading = rotate(c.carrier, { x: Math.sin(c.steer), y: 0, z: -Math.cos(c.steer) })
  const fwd = normalize(sub(heading, scale(n, dot(heading, n))))
  const lat = normalize(cross(fwd, n))
  // Axle fore/aft and lateral motion is locked to the chassis: slide is measured on the chassis.
  const abs = chassis.velocityAtPoint(c.point as Vector)
  const raw = c.ground ? sub(abs, c.ground) : abs
  const v = c.hold ? sub(raw, c.hold) : raw
  const vLong = dot(v, fwd)
  const out = solveGrip({
    load: c.load,
    vLong,
    vLat: dot(v, lat),
    gLong: dot(GRAVITY, fwd),
    gLat: dot(GRAVITY, lat),
    driveForce: c.driveForce,
    brake: c.brake,
    massShare,
    frictionSlip: tuning.frictionSlip * c.tire.grip,
    sideFriction: tuning.sideFriction * c.tire.side,
    rolling: c.tire.rolling,
    dt,
  })
  const up = rotate(chassis.rotation(), { x: 0, y: 1, z: 0 })
  chassis.applyImpulseAtPoint(scale(fwd, out.longImpulse), c.point, true)
  chassis.applyImpulseAtPoint(scale(lat, out.latImpulse), add(c.point, scale(up, tuning.rollCenter)), true)
  // Held at a standstill, the wheel stands still: what the contact reads then is solver jitter (a
  // coupled trailer's joint keeps some), not rolling.
  return c.hold ? 0 : vLong
}
