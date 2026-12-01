import type { RigidBody } from '@dimforge/rapier3d-compat'
import { rotateByQuat, type Vec3 } from '@/game/core/math'
import type { GroundAt } from './cablePath'
import type { Winch } from './winch'

const r: Vec3 = { x: 0, y: 0, z: 0 }
const v: Vec3 = { x: 0, y: 0, z: 0 }
const impulse: Vec3 = { x: 0, y: 0, z: 0 }

/** World position of the winch fairlead on `chassis`, written into `out`. */
export const fairleadOf = (winch: Winch, chassis: RigidBody, out: Vec3): Vec3 => {
  const p = chassis.translation()
  rotateByQuat(chassis.rotation(), winch.spec.mount, r)
  out.x = p.x + r.x
  out.y = p.y + r.y
  out.z = p.z + r.z
  return out
}

/**
 * One fixed step of a vehicle's winch: updates its fairlead, steps the drum and cable (bent over
 * `groundAt`), and pulls the chassis at the fairlead. Nothing to do while unhooked but the fairlead.
 */
export const stepVehicleWinch = (winch: Winch, chassis: RigidBody, drive: number, dt: number, groundAt: GroundAt | null = null): void => {
  const fairlead = fairleadOf(winch, chassis, winch.fairlead)
  if (!winch.attached) return
  // Fairlead velocity: v + ω × r, r from the center of mass.
  const com = chassis.worldCom()
  r.x = fairlead.x - com.x
  r.y = fairlead.y - com.y
  r.z = fairlead.z - com.z
  const lin = chassis.linvel()
  const w = chassis.angvel()
  v.x = lin.x + w.y * r.z - w.z * r.y
  v.y = lin.y + w.z * r.x - w.x * r.z
  v.z = lin.z + w.x * r.y - w.y * r.x
  const tension = winch.step(drive, fairlead, v, dt, groundAt)
  if (tension <= 0) return
  const j = tension * dt
  impulse.x = winch.direction.x * j
  impulse.y = winch.direction.y * j
  impulse.z = winch.direction.z * j
  chassis.applyImpulseAtPoint(impulse, fairlead, true)
}
