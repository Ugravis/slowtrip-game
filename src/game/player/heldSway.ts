/**
 * Motion of an item held in front of the camera, relative to it: a figure-eight swing with the steps on foot,
 * and a lag behind the look as the view turns (the item trails, then catches up).
 */
export interface HeldSwaySettings {
  /** Step length at rest speed and its growth per m/s, as the head bob's (see `HeadBobSettings`): in step with it. */
  stepLength: number
  stepGrowth: number
  /** Side and vertical swing at `runSpeed`, in m. */
  swingX: number
  swingY: number
  /** Speed of the full swing, in m/s; slower walks swing less. */
  runSpeed: number
  /** Item turn behind the view, in rad per rad/s of look rate; capped at `maxLag`. */
  lag: number
  maxLag: number
  /** How fast the lag and the swing amount follow, in 1/s. */
  response: number
}

export const DEFAULT_HELD_SWAY: HeldSwaySettings = {
  stepLength: 0.9,
  stepGrowth: 0.12,
  swingX: 0.005,
  swingY: 0.004,
  runSpeed: 8,
  lag: 0.02,
  maxLag: 0.06,
  response: 6,
}

export interface HeldSwayState {
  phase: number
  /** Smoothed ground speed driving the swing, in m/s. */
  speed: number
  /** Offset to apply to the item, in camera space: position in m, rotation in rad. */
  x: number
  y: number
  yaw: number
  pitch: number
}

export const createHeldSway = (): HeldSwayState => ({ phase: 0, speed: 0, x: 0, y: 0, yaw: 0, pitch: 0 })

const clamp = (v: number, max: number): number => Math.max(-max, Math.min(max, v))

/**
 * One frame. `speed`: ground speed in m/s (0 when not walking: flying swings nothing); `yawRate` / `pitchRate`:
 * look rates in rad/s, positive turning left / up.
 */
export const updateHeldSway = (
  s: HeldSwayState,
  dt: number,
  speed: number,
  yawRate: number,
  pitchRate: number,
  settings: HeldSwaySettings = DEFAULT_HELD_SWAY,
): void => {
  if (dt <= 0) return
  const k = 1 - Math.exp(-settings.response * dt)
  s.speed += (speed - s.speed) * k
  // One turn is two steps.
  s.phase = (s.phase + (Math.PI * s.speed * dt) / (settings.stepLength + settings.stepGrowth * s.speed)) % (2 * Math.PI)
  const amount = Math.min(s.speed / settings.runSpeed, 1)
  // Side to side once a turn, down at each step: a figure eight.
  s.x = Math.sin(s.phase) * settings.swingX * amount
  s.y = -0.5 * (1 - Math.cos(2 * s.phase)) * settings.swingY * amount
  // Trails the look: turning left leaves the item turned right of the view.
  s.yaw += (clamp(-yawRate * settings.lag, settings.maxLag) - s.yaw) * k
  s.pitch += (clamp(-pitchRate * settings.lag, settings.maxLag) - s.pitch) * k
}
