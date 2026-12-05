import { clamp, damp } from '@/game/core/math'

/**
 * First-person head motion on foot: a faint step bob (down at each footfall, a slight sway from foot to
 * foot), a dip on landing, a lean into sideways moves, a wider view sprinting, and the eye lowered while
 * crouched. Kept small and smooth: big or quick head motion makes players sick. Pure numbers, a few
 * multiplications a frame: the caller adds the offset to the camera.
 */
export interface HeadBobState {
  /** Stride phase in radians: one turn is two steps. */
  phase: number
  /** 0 standing still or in the air, 1 striding: fades the bob in and out. */
  amount: number
  /** Smoothed horizontal speed, in m/s. */
  speed: number
  /** 0 standing, 1 crouched, smoothed. */
  crouch: number
  /** Smoothed sideways speed (+ is right), in m/s. */
  lateral: number
  /** Field of view added, in degrees, smoothed: eases in and out of a sprint. */
  fov: number
  /** Landing dip, in meters (negative is down), and its rate: a damped spring. */
  dip: number
  dipRate: number
  /** Last frame's grounded flag and the falling speed while in the air, for the landing dip. */
  grounded: boolean
  airSpeed: number
}

export interface HeadBobOffset {
  /** Sideways, along the camera's right, in meters. */
  x: number
  /** Up, in meters: the bob, the landing dip and the crouch together. */
  y: number
  /** Roll around the view axis, in radians: the lean into sideways moves. */
  roll: number
  /** Field of view to add, in degrees. */
  fov: number
}

export interface HeadBobSettings {
  /** Bob height per m/s of speed, in meters: a walk bobs a little, a sprint more. */
  bobPerSpeed: number
  /** Side sway as a fraction of the bob height. */
  sway: number
  /** Lean in radians per m/s of sideways speed, and its cap. */
  lean: number
  leanMax: number
  /** Field of view widening (degrees) from `fovFrom` m/s to its full amount at `fovTo` m/s. */
  fovKick: number
  fovFrom: number
  fovTo: number
  /** Step length at rest speed and its growth per m/s: longer strides when running. */
  stepLength: number
  stepGrowth: number
  /** How far the eye goes down crouched, in meters. */
  crouchDrop: number
  /** Crouching and standing up speed (higher is quicker). */
  crouchRate: number
  /** Landing: dip per m/s of falling speed, its cap, the spring's stiffness and damping. */
  landDip: number
  landDipMax: number
  stiffness: number
  damping: number
}

export const DEFAULT_HEAD_BOB: HeadBobSettings = {
  bobPerSpeed: 0.003,
  sway: 0.3,
  lean: 0.002,
  leanMax: 0.018,
  fovKick: 5,
  fovFrom: 4,
  fovTo: 8,
  stepLength: 0.9,
  stepGrowth: 0.12,
  crouchDrop: 0.6,
  crouchRate: 10,
  landDip: 0.012,
  landDipMax: 0.15,
  stiffness: 120,
  damping: 16,
}

/** Below this speed the walker is standing still, in m/s. */
const STILL = 0.3

export const createHeadBob = (): HeadBobState => ({
  phase: 0,
  amount: 0,
  speed: 0,
  crouch: 0,
  lateral: 0,
  fov: 0,
  dip: 0,
  dipRate: 0,
  grounded: true,
  airSpeed: 0,
})

/**
 * Advances the head motion one frame and writes it into `out`. `speed` is the horizontal speed, `lateral`
 * its part along the view's right, `vy` the vertical velocity after the move.
 */
export const updateHeadBob = (
  bob: HeadBobState,
  out: HeadBobOffset,
  dt: number,
  speed: number,
  lateral: number,
  vy: number,
  grounded: boolean,
  crouched: boolean,
  settings: HeadBobSettings = DEFAULT_HEAD_BOB,
): HeadBobOffset => {
  bob.speed += (speed - bob.speed) * damp(10, dt)
  const striding = grounded && bob.speed > STILL
  bob.amount += (Number(striding) - bob.amount) * damp(8, dt)
  if (bob.amount > 0.001) bob.phase = (bob.phase + (Math.PI * bob.speed * dt) / (settings.stepLength + settings.stepGrowth * bob.speed)) % (2 * Math.PI)
  bob.crouch += (Number(crouched) - bob.crouch) * damp(settings.crouchRate, dt)
  bob.lateral += ((grounded ? lateral : 0) - bob.lateral) * damp(5, dt)

  // Landing: a kick down the size of the fall, the spring brings the head back.
  if (grounded && !bob.grounded) bob.dipRate -= Math.min(bob.airSpeed * settings.landDip, settings.landDipMax) * Math.sqrt(settings.stiffness)
  bob.airSpeed = grounded ? 0 : Math.max(bob.airSpeed, -vy)
  bob.grounded = grounded
  bob.dipRate += (-settings.stiffness * bob.dip - settings.damping * bob.dipRate) * dt
  bob.dip += bob.dipRate * dt

  const height = settings.bobPerSpeed * bob.speed * bob.amount
  const s = Math.sin(bob.phase)
  // Lowest at each footfall (twice a stride), swaying toward the foot that carries the weight.
  out.y = -height * 0.5 * (1 - Math.cos(2 * bob.phase)) + bob.dip - settings.crouchDrop * bob.crouch
  out.x = height * settings.sway * s
  out.roll = clamp(-bob.lateral * settings.lean, -settings.leanMax, settings.leanMax)
  const fov = grounded ? settings.fovKick * clamp((bob.speed - settings.fovFrom) / (settings.fovTo - settings.fovFrom), 0, 1) : bob.fov
  bob.fov += (fov - bob.fov) * damp(4, dt)
  out.fov = bob.fov
  return out
}
