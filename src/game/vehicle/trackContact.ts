import { clamp } from '@/game/core/math'

/** One road wheel's patch of belt on the ground, for one physics step. */
export interface TrackGripInput {
  /** Vertical load on the road wheel, in N. */
  load: number
  /** Contact velocity relative to the ground, along the belt and across it, in m/s. */
  vLong: number
  vLat: number
  /** Gravity projected on the same directions: anticipated so a held track stands still on a slope. */
  gLong: number
  gLat: number
  /** Commanded belt speed, in m/s (negative backing up). */
  belt: number
  /** Most force the motor puts through this patch, in N (its share of the track's relief and power cap). */
  cap: number
  /** Engine force through this patch on top of the belt servo, in N (a mechanical drive's; 0 hydrostatic). */
  push?: number
  /** Share of the vehicle mass carried by this patch: cancels sliding in one step. */
  massShare: number
  /** Grip along the belt (grousers in the ground) and across it (skidding), relative to the load. */
  friction: number
  sideFriction: number
  /** Belt and road wheel losses (drag force / load). */
  rolling: number
  dt: number
}

export interface TrackGripOutput {
  longImpulse: number
  latImpulse: number
  /** What the motor put through the patch, before the belt's own losses (its load). */
  driveImpulse: number
  /** The ground could not take the motor's push: the belt slips along. */
  slipping: boolean
  /** The patch skids sideways (turning, or sliding down a side slope). */
  skidding: boolean
}

/**
 * Hydrostatic belt patch: the motor drives the belt at its commanded speed, so the patch's impulse
 * along the belt aims to carry the ground contact at that speed, up to the motor's cap and the grip
 * along the belt; across the belt it cancels the sideways sliding with what grip is left, on a
 * friction ellipse (grousers grip along the belt far better than across it). A belt that pulls hard
 * skids sideways easily: that is what lets the tracks turn the vehicle.
 */
export const solveTrack = (i: TrackGripInput): TrackGripOutput => {
  const maxLong = i.load * i.friction * i.dt
  const maxLat = i.load * i.sideFriction * i.dt
  const capImpulse = Math.min(i.cap * i.dt, maxLong)
  const want = -(i.vLong - i.belt + i.gLong * i.dt) * i.massShare + (i.push ?? 0) * i.dt
  const drive = clamp(want, -capImpulse, capImpulse)
  let long = drive
  // Slipping along: the grip, not the motor, bounded the push.
  const slipping = Math.abs(want) > maxLong && capImpulse >= maxLong
  // Losses oppose the belt's motion, never reverse it: the servo makes them up within its cap.
  const roll = i.rolling * i.load * i.dt
  long -= clamp(i.vLong * i.massShare, -roll, roll)
  const used = maxLong > 0 ? Math.min(1, Math.abs(long) / maxLong) : 1
  const latMax = maxLat * Math.sqrt(1 - used * used)
  const wantLat = -(i.vLat + i.gLat * i.dt) * i.massShare
  const lat = clamp(wantLat, -latMax, latMax)
  return { longImpulse: long, latImpulse: lat, driveImpulse: drive, slipping, skidding: Math.abs(wantLat) > latMax }
}
