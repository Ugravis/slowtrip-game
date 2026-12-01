import type { RigidBody } from '@dimforge/rapier3d-compat'
import { rotateByQuat, type Vec3 } from '@/game/core/math'
import type { Anchor } from './anchors'
import type { GroundAt } from './cablePath'
import type { Winch } from './winch'

const r: Vec3 = { x: 0, y: 0, z: 0 }
const v: Vec3 = { x: 0, y: 0, z: 0 }
const av: Vec3 = { x: 0, y: 0, z: 0 }
const impulse: Vec3 = { x: 0, y: 0, z: 0 }

/** World position of `local` (chassis space) on `chassis`, written into `out`. */
const toWorld = (chassis: RigidBody, local: Vec3, out: Vec3): Vec3 => {
  const p = chassis.translation()
  rotateByQuat(chassis.rotation(), local, r)
  out.x = p.x + r.x
  out.y = p.y + r.y
  out.z = p.z + r.z
  return out
}

/** World velocity of `body` at world point `at`: v + ω × r, r from the center of mass. Written into `out`. */
const pointVelocity = (body: RigidBody, at: Vec3, out: Vec3): Vec3 => {
  const com = body.worldCom()
  r.x = at.x - com.x
  r.y = at.y - com.y
  r.z = at.z - com.z
  const lin = body.linvel()
  const w = body.angvel()
  out.x = lin.x + w.y * r.z - w.z * r.y
  out.y = lin.y + w.z * r.x - w.x * r.z
  out.z = lin.z + w.x * r.y - w.y * r.x
  return out
}

/** World position of the winch fairlead on `chassis`, written into `out`. */
export const fairleadOf = (winch: Winch, chassis: RigidBody, out: Vec3): Vec3 => toWorld(chassis, winch.spec.mount, out)

/** Moves a tow point anchor with the chassis carrying it. No-op for a static anchor. */
export const placeTowAnchor = (anchor: Anchor, chassis: RigidBody): void => {
  if (anchor.carrier) toWorld(chassis, anchor.carrier.mount, anchor.position)
}

/**
 * One fixed step of a vehicle's winch: updates its fairlead, steps the drum and cable (bent over
 * `groundAt`), and pulls the chassis at the fairlead. Nothing to do while unhooked but the fairlead.
 * Hooked to another vehicle's tow point, `anchorBody` is that vehicle's chassis: the cable pulls it
 * back at the tow point, so the lighter or freer of the two moves the most.
 */
export const stepVehicleWinch = (
  winch: Winch,
  chassis: RigidBody,
  drive: number,
  dt: number,
  groundAt: GroundAt | null = null,
  anchorBody: RigidBody | null = null,
): void => {
  const fairlead = fairleadOf(winch, chassis, winch.fairlead)
  const anchor = winch.anchor
  if (!anchor) return
  const towed = anchor.carrier && anchorBody ? anchorBody : null
  if (towed) {
    placeTowAnchor(anchor, towed)
    pointVelocity(towed, anchor.position, av)
  }
  pointVelocity(chassis, fairlead, v)
  const tension = winch.step(drive, fairlead, v, dt, groundAt, towed ? av : null)
  if (tension <= 0) return
  const j = tension * dt
  impulse.x = winch.direction.x * j
  impulse.y = winch.direction.y * j
  impulse.z = winch.direction.z * j
  chassis.applyImpulseAtPoint(impulse, fairlead, true)
  if (!towed) return
  impulse.x = winch.endDirection.x * j
  impulse.y = winch.endDirection.y * j
  impulse.z = winch.endDirection.z * j
  towed.applyImpulseAtPoint(impulse, winch.end, true)
}
