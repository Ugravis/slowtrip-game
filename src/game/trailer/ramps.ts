import { clamp, rotateByQuat, type Quat, type Vec3 } from '@/game/core/math'
import { DECK_COLLIDER_GROUPS } from '@/game/physics/groups'
import type { RampSpec } from './trailerConfig'

/**
 * Ground height under a world point: the first static surface met going down from (x, y, z) within
 * `maxDistance`, or null. Static only: a ramp never rests on a vehicle (the one backing up it).
 */
export type GroundProbe = (x: number, y: number, z: number, maxDistance: number) => number | null

/** Lowest a ramp points, in radians from the deck: a tail sunk in a dip tilts it up a little, no more. */
export const MIN_RAMP_ANGLE = -0.3
/** Seconds to lower or raise the ramps. */
export const RAMP_TIME = 5
/** How fast a ramp's tip drops back onto the ground, in rad/s: lifted by an obstacle at once, it falls back under gravity. */
const FALL_RATE = 2.5
/** Fitting iterations: each one re-probes the ground under the tip moved by the last. */
const ITERATIONS = 3

const tip: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Down-angle, in radians from the deck, that rests a ramp of `length` hinged at `hinge` (world) on the
 * ground: `back` and `up` are the trailer's rear and up axes (world). Starts from `start` and moves the
 * tip onto the ground found under it, a few times over. No ground within reach, or too far down: the
 * ramp hangs at `maxAngle`.
 */
export const fitRampAngle = (hinge: Vec3, back: Vec3, up: Vec3, length: number, maxAngle: number, start: number, ground: GroundProbe): number => {
  // The tip's height is hinge.y + length (A cos φ - B sin φ) = hinge.y + length R cos(φ + α).
  const a = back.y
  const b = up.y
  const r = Math.hypot(a, b)
  const alpha = Math.atan2(b, a)
  let angle = clamp(start, MIN_RAMP_ANGLE, maxAngle)
  for (let i = 0; i < ITERATIONS; i++) {
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    tip.x = hinge.x + length * (c * back.x - s * up.x)
    tip.z = hinge.z + length * (c * back.z - s * up.z)
    const from = hinge.y + length * 0.5
    const g = ground(tip.x, from, tip.z, length * 2)
    if (g === null) return maxAngle
    const wanted = Math.acos(clamp((g - hinge.y) / length / r, -1, 1)) - alpha
    const next = clamp(wanted, MIN_RAMP_ANGLE, maxAngle)
    if (Math.abs(next - angle) < 1e-3) return next
    angle = next
  }
  return angle
}

/** What a ramp collider must offer: placed on its trailer, made solid or not. */
export interface RampCollider {
  setTranslationWrtParent(t: Vec3): void
  setRotationWrtParent(q: Quat): void
  setCollisionGroups(groups: number): void
}

/** Where a ramp is drawn: tilted about the hinge, slid along the deck, dropped under it. */
export interface RampPose {
  /** Rotation about the hinge (chassis +X), in radians: positive points the ramp down, -π/2 upright. */
  tilt: number
  /** Offset along the deck, in ramp lengths (negative: under the deck, toward the front). */
  slide: number
  /** Offset down under the deck, as a share of the deck's depth. */
  drop: number
}

/** The share of an animation done, eased in and out. */
const ease = (t: number): number => t * t * (3 - 2 * t)

/** Pose of a ramp of `kind` at `progress` (0 stowed, 1 down) tilted `angle` once down, written into `out`. */
export const rampPose = (kind: RampSpec['kind'], progress: number, angle: number, out: RampPose): RampPose => {
  out.slide = 0
  out.drop = 0
  if (kind === 'slide') {
    // Slid out from under the deck first, then tilted down.
    const out1 = ease(clamp(progress / 0.5, 0, 1))
    out.slide = out1 - 1
    out.drop = 1 - out1
    out.tilt = angle * ease(clamp((progress - 0.5) / 0.5, 0, 1))
    return out
  }
  out.tilt = -Math.PI / 2 + (angle + Math.PI / 2) * ease(progress)
  return out
}

export type RampPhase = 'up' | 'lowering' | 'down' | 'raising'

const BACK: Vec3 = { x: 0, y: 0, z: 1 }
const UP: Vec3 = { x: 0, y: 1, z: 0 }

/**
 * A carrier's ramps: lowered and raised over `RAMP_TIME`, their tips kept on the ground while down
 * (the trailer parked on a slope, or dragging them along). Their colliders are drivable only once
 * fully down, and never push anything: they only carry the wheels driving up them (see `DECK_GROUP`).
 */
export class Ramps {
  /** 0 stowed, 1 down. */
  progress = 0
  /** Down-angle from the deck, in radians, the ramps rest at once down. */
  angle: number
  private wanted = false
  private solid = false
  private placed = Number.NaN
  private readonly hinge: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly back: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly up: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly at: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly rotation: Quat = { x: 0, y: 0, z: 0, w: 1 }

  constructor(
    readonly spec: RampSpec,
    private readonly colliders: readonly RampCollider[],
  ) {
    this.angle = spec.maxAngle / 2
    for (const c of colliders) c.setCollisionGroups(0)
  }

  get phase(): RampPhase {
    if (this.wanted) return this.progress >= 1 ? 'down' : 'lowering'
    return this.progress <= 0 ? 'up' : 'raising'
  }

  /** Lowering, raising, or down: not stowed. */
  get out(): boolean {
    return this.wanted || this.progress > 0
  }

  /** Still moving to where they were sent: the trailer must keep being stepped. */
  get moving(): boolean {
    return this.wanted ? this.progress < 1 : this.progress > 0
  }

  lower(): void {
    this.wanted = true
  }

  raise(): void {
    this.wanted = false
  }

  /** Stowed at once (respawns). */
  stow(): void {
    this.wanted = false
    this.progress = 0
    this.setSolid(false)
  }

  /**
   * One physics step: the ramps move toward where they were sent, and out of their stowage their tips
   * follow the ground (`ground` null: they keep their angle). `position` and `rotation`: the trailer's
   * chassis pose.
   */
  step(dt: number, position: Vec3, rotation: Quat, ground: GroundProbe | null): void {
    const rate = dt / RAMP_TIME
    this.progress = clamp(this.progress + (this.wanted ? rate : -rate), 0, 1)
    if (this.progress > 0 && ground) {
      const { hinge, length, maxAngle } = this.spec
      rotateByQuat(rotation, BACK, this.back)
      rotateByQuat(rotation, UP, this.up)
      this.at.x = 0
      this.at.y = hinge.y
      this.at.z = hinge.z
      rotateByQuat(rotation, this.at, this.hinge)
      this.hinge.x += position.x
      this.hinge.y += position.y
      this.hinge.z += position.z
      const target = fitRampAngle(this.hinge, this.back, this.up, length, maxAngle, this.angle, ground)
      // An obstacle lifts the tip at once; with the ground falling away, it drops back.
      this.angle = target <= this.angle ? target : Math.min(target, this.angle + FALL_RATE * dt)
    }
    const down = this.progress >= 1
    this.setSolid(down)
    if (down && this.angle !== this.placed) this.place()
  }

  private setSolid(solid: boolean): void {
    if (solid === this.solid) return
    this.solid = solid
    for (const c of this.colliders) c.setCollisionGroups(solid ? DECK_COLLIDER_GROUPS : 0)
    if (solid) this.placed = Number.NaN
  }

  /** Moves the colliders to the ramps' angle: hinged at the tail, pointing back and down. */
  private place(): void {
    const { hinge, length, thickness, lanes } = this.spec
    const a = this.angle
    const half = a / 2
    this.rotation.x = Math.sin(half)
    this.rotation.w = Math.cos(half)
    // The plank's center, from the hinge: half its length back, half its thickness down, tilted.
    const dz = length / 2
    const dy = -thickness / 2
    const y = hinge.y + dy * Math.cos(a) - dz * Math.sin(a)
    const z = hinge.z + dy * Math.sin(a) + dz * Math.cos(a)
    for (let i = 0; i < this.colliders.length; i++) {
      this.at.x = lanes[i]!
      this.at.y = y
      this.at.z = z
      this.colliders[i]!.setTranslationWrtParent(this.at)
      this.colliders[i]!.setRotationWrtParent(this.rotation)
    }
    this.placed = a
  }
}
