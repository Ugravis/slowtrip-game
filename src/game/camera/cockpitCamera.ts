import { clamp, damp } from '@/game/core/math'

/** Head rotation relative to the chassis, in radians; 0 / 0 looks straight ahead. */
export interface CockpitLook {
  yaw: number
  pitch: number
  idleTime: number
}

const YAW_LIMIT = 2.4
const PITCH_MIN = -1.1
const PITCH_MAX = 0.9
/** Seconds without look input before the head turns back to the road, when moving. */
const RECENTER_DELAY = 2
const RECENTER_RATE = 2
/** Vehicle must move faster than this (m/s) for the head to recenter on its own. */
const RECENTER_MIN_SPEED = 1.5

export const createCockpitLook = (): CockpitLook => ({ yaw: 0, pitch: 0, idleTime: 0 })

/** Driver's head: look input turns it within neck limits; it faces the road again once driving. */
export const updateCockpitLook = (state: CockpitLook, look: { yaw: number; pitch: number }, speed: number, dt: number): void => {
  const hasLook = look.yaw !== 0 || look.pitch !== 0
  state.idleTime = hasLook ? 0 : state.idleTime + dt
  state.yaw = clamp(state.yaw + look.yaw, -YAW_LIMIT, YAW_LIMIT)
  state.pitch = clamp(state.pitch + look.pitch, PITCH_MIN, PITCH_MAX)
  if (state.idleTime > RECENTER_DELAY && Math.abs(speed) > RECENTER_MIN_SPEED) {
    const k = 1 - damp(RECENTER_RATE, dt)
    state.yaw *= k
    state.pitch *= k
  }
}
