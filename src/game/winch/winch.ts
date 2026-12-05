import { clamp, lerp, smoothstep, type Vec3 } from '@/game/core/math'
import { anchorPoint, type Anchor } from './anchors'
import { MAX_BENDS, wrapOverGround, type GroundAt } from './cablePath'

/** Where a winch sits on the vehicle: names it in the HUD. */
export type WinchLabel = 'front' | 'rear' | 'deck'

/** A winch of a vehicle: where the cable leaves it. Pull and cable follow from the vehicle (see `Winch`). */
export interface WinchSpec {
  label: WinchLabel
  /** Fairlead, where the cable leaves the vehicle, in chassis space. */
  mount: Vec3
}

const G = 9.81
/** Usual sizing rule: a winch rated at 1.5 times the vehicle's weight. */
export const RATING_FACTOR = 1.5
/** Cable on the drum, in meters: also the reach to pick an anchor. */
export const CABLE_LENGTH = 20
/** Shortest cable left out: the hook stops at the fairlead. */
const MIN_LENGTH = 0.5
/** Slack left when hooking, in meters. */
const HOOK_SLACK = 0.3
/**
 * Drum speeds, in m/s. Slack cable: taken up or let out fast, the same both ways. Under load:
 * winding falls from `LOADED_IN` to a crawl at the rated pull; paying out is braked.
 */
const SLACK_SPEED = 1.9
const LOADED_IN = 0.45
const LOADED_OUT = 0.6
/** Winding speed left at the rated pull, as a share of `LOADED_IN`. */
const FULL_LOAD_SPEED = 0.25
/** The drum shifts from slack to loaded speeds over this share of the rated pull. */
const TAKE_UP_LOAD = 0.08
/**
 * Cable spring, tuned from the vehicle mass: this natural frequency, this damping ratio.
 * Soft enough to stay stable at the physics step, stiff enough to read as a steel cable.
 */
const CABLE_FREQUENCY = 1.2
const CABLE_DAMPING = 0.6
/** Tension above this share of the capacity counts as stalled. */
const STALL_SHARE = 0.98

const spanBends: Vec3[] = Array.from({ length: MAX_BENDS }, () => ({ x: 0, y: 0, z: 0 }))
const spanEnd: Vec3 = { x: 0, y: 0, z: 0 }

/** Cable path length from `from` to `anchor`, bent over the ground: whether a cable reaches it. */
export const cableSpan = (from: Vec3, anchor: Anchor, groundAt: GroundAt | null): number => {
  const end = anchorPoint(anchor, from, spanEnd)
  const n = groundAt ? wrapOverGround(from, end, groundAt, spanBends) : 0
  let span = 0
  let p = from
  for (let i = 0; i <= n; i++) {
    const q = i < n ? spanBends[i]! : end
    span += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)
    p = q
  }
  return span
}

/**
 * Winch simulation: a one-sided spring along the cable path, from the fairlead over the ground
 * to the anchor, its rest length the cable paid out. The pull is capped at the rated capacity:
 * past it, the drum stalls and its brake lets cable out, so the force never grows unbounded.
 * Plain TS, no physics engine: the caller applies `tension` along `direction` at the fairlead.
 */
export class Winch {
  anchor: Anchor | null = null
  /** Rated line pull, in N, from the vehicle mass. */
  readonly capacity: number
  readonly cableLength = CABLE_LENGTH
  /** Cable paid out (spring rest length), in meters. */
  length = 0
  /** Line pull, in N, as of the last step. */
  tension = 0
  /** The drum asked to wind in but the load held it. */
  stalled = false
  /** Cable path length, fairlead to anchor over the bends, as of the last step. */
  span = 0
  /** Unit vector from the fairlead toward the first bend (or the anchor), as of the last step. */
  readonly direction: Vec3 = { x: 0, y: 0, z: 0 }
  /** Unit vector from the anchor end toward the last bend (or the fairlead): where the cable pulls the anchor. */
  readonly endDirection: Vec3 = { x: 0, y: 0, z: 0 }
  /** Where the cable leaves the anchor, as of the last step. */
  readonly end: Vec3 = { x: 0, y: 0, z: 0 }
  /** Where the cable leaves the vehicle, world space, as of the last step: where anchors are reached from. */
  readonly fairlead: Vec3 = { x: 0, y: 0, z: 0 }
  /** Where the cable bends over the ground, fairlead to anchor: the first `bendCount` are valid. */
  readonly bends: Vec3[] = Array.from({ length: MAX_BENDS }, () => ({ x: 0, y: 0, z: 0 }))
  bendCount = 0
  private stiffness = 0
  private damping = 0

  constructor(
    readonly spec: WinchSpec,
    /** Mass pulled, in kg: sets the rating and the cable spring. */
    private readonly mass: number,
  ) {
    this.capacity = RATING_FACTOR * mass * G
    this.tune(mass)
  }

  /** Cable spring for `mass` on the far end: the vehicle's own, or both vehicles' reduced mass when it pulls another. */
  private tune(mass: number): void {
    const w = 2 * Math.PI * CABLE_FREQUENCY
    this.stiffness = mass * w * w
    this.damping = 2 * CABLE_DAMPING * Math.sqrt(this.stiffness * mass)
  }

  get attached(): boolean {
    return this.anchor !== null
  }

  /** Cable path from `fairlead` to the anchor, over the ground: updates the bends, end, direction and span. */
  private trace(fairlead: Vec3, groundAt: GroundAt | null): number {
    const end = anchorPoint(this.anchor!, fairlead, this.end)
    this.bendCount = groundAt ? wrapOverGround(fairlead, end, groundAt, this.bends) : 0
    let span = 0
    let px = fairlead.x
    let py = fairlead.y
    let pz = fairlead.z
    for (let i = 0; i <= this.bendCount; i++) {
      const q = i < this.bendCount ? this.bends[i]! : end
      const len = Math.hypot(q.x - px, q.y - py, q.z - pz)
      if (i === 0 && len > 1e-6) {
        this.direction.x = (q.x - px) / len
        this.direction.y = (q.y - py) / len
        this.direction.z = (q.z - pz) / len
      }
      if (i === this.bendCount && len > 1e-6) {
        this.endDirection.x = (px - q.x) / len
        this.endDirection.y = (py - q.y) / len
        this.endDirection.z = (pz - q.z) / len
      }
      span += len
      px = q.x
      py = q.y
      pz = q.z
    }
    this.span = span
    return span
  }

  /**
   * Hooks the cable to `anchor`, slightly slack. False when the cable path is longer than the cable.
   * `anchorMass`: mass of the vehicle carrying a tow point, in kg; the two vehicles pull on each other.
   */
  attach(anchor: Anchor, fairlead: Vec3, groundAt: GroundAt | null = null, anchorMass: number | null = null): boolean {
    const previous = this.anchor
    this.anchor = anchor
    const span = this.trace(fairlead, groundAt)
    if (span > this.cableLength) {
      this.anchor = previous
      return false
    }
    this.length = Math.min(this.cableLength, span + HOOK_SLACK)
    this.tune(anchorMass ? (this.mass * anchorMass) / (this.mass + anchorMass) : this.mass)
    this.tension = 0
    this.stalled = false
    return true
  }

  detach(): void {
    this.anchor = null
    this.tension = 0
    this.stalled = false
    this.bendCount = 0
  }

  /**
   * One fixed step. `drive`: +1 winds in, -1 pays out, 0 holds on the brake (any value between
   * scales the speed). `fairleadVelocity` is the world velocity of the fairlead point;
   * `anchorVelocity`, that of a moving anchor (a tow point) at the cable end.
   * Returns the tension, in N; `direction` says where it pulls the vehicle, `endDirection` the anchor.
   */
  step(
    drive: number,
    fairlead: Vec3,
    fairleadVelocity: Vec3,
    dt: number,
    groundAt: GroundAt | null = null,
    anchorVelocity: Vec3 | null = null,
  ): number {
    if (!this.anchor) return 0
    const { capacity, cableLength } = this
    const span = this.trace(fairlead, groundAt)

    // Drum: fast on a slack cable, slowing with the load, stopped at the rated pull.
    const load = this.tension / capacity
    const loaded = smoothstep(0, TAKE_UP_LOAD, load)
    this.stalled = drive > 0 && load >= STALL_SHARE
    if (drive > 0 && !this.stalled) {
      const speed = lerp(SLACK_SPEED, LOADED_IN * (1 - (1 - FULL_LOAD_SPEED) * clamp(load, 0, 1)), loaded)
      this.length = Math.max(MIN_LENGTH, this.length - drive * speed * dt)
    } else if (drive < 0) {
      this.length = Math.min(cableLength, this.length - drive * lerp(SLACK_SPEED, LOADED_OUT, loaded) * dt)
    }

    // Cable: pulls only when stretched. Stretch rate: the fairlead moving away along the first span,
    // and a moving anchor along the last one.
    const stretch = span - this.length
    if (stretch <= 0) {
      this.tension = 0
      return 0
    }
    const dir = this.direction
    let rate = -(fairleadVelocity.x * dir.x + fairleadVelocity.y * dir.y + fairleadVelocity.z * dir.z)
    if (anchorVelocity) {
      const e = this.endDirection
      rate -= anchorVelocity.x * e.x + anchorVelocity.y * e.y + anchorVelocity.z * e.z
    }
    this.tension = clamp(this.stiffness * stretch + this.damping * rate, 0, capacity)
    // Past the rated pull the brake slips: the drum lets out cable so the spring stays at capacity.
    const maxStretch = capacity / this.stiffness
    if (stretch > maxStretch) this.length = Math.min(cableLength, span - maxStretch)
    return this.tension
  }
}
