import type { Collider, ConvexPolyhedron, RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { CHASSIS_GROUP } from '@/game/physics/groups'
import { dot, mulQuat, rotate, type Quat } from './attitude'
import { BeltProbe } from './beltProbe'
import type { DriveInput } from './driveLogic'
import { HydrostaticDrive } from './hydrostatic'
import { MechanicalTrackDrive, type TrackDrive } from './trackDrive'
import { clamp } from '@/game/core/math'
import { SprungVehicle, type GroundContact, type Support } from './sprungVehicle'
import { springAccel } from './suspension'
import { Steering } from './steering'
import { add, scale, sub } from './tireContact'
import { solveTrack } from './trackContact'
import { trackEnds } from './trackLayout'
import { NOMINAL_PRESSURE } from './tirePressure'
import type { TrackedSpec, VehicleTuning } from './vehicleConfig'
import type { WheelProbeApi } from './wheelProbe'

const GRAVITY = { x: 0, y: -9.81, z: 0 }
const UP = { x: 0, y: 1, z: 0 }
const FORWARD = { x: 0, y: 0, z: -1 }
/** Grip across the belt relative to along it: the grousers dig along, the patch skids across. */
const SIDE_GRIP = 0.5
/** Belt and road wheel losses on firm ground (drag force / load): rubber tracks lose about 5 %. */
const TRACK_ROLLING = 0.05
/** Track losses' growth with speed, per m/s (about 0.09 of the weight at 45 km/h, as tracked vehicles see). */
const TRACK_ROLLING_SPEED = 0.003

/** Half the thickness of the belt slabs swept under the road wheels, in meters. */
const SLAB_HALF_THICKNESS = 0.04
/**
 * The belt's underside under each road wheel, seen from the side: an arc this wide in radius rather
 * than a flat slab, so an obstacle coming under the belt lifts the road wheel progressively (a slab's
 * corner meets a log's flank at half its height at once). It rises only about 9 cm halfway to the next
 * road wheel: a log there sinks that little into the belt between them.
 */
const BELT_RADIUS = 0.7
/**
 * The arc's facets (Rapier sweeps curved shapes centimeters off; each vertex costs sweep time) and how
 * far up it reaches each way: 35 cm, about 60 cm ahead and behind the hub.
 */
const ARC_STEP = Math.PI / 6
const ARC_REACH = Math.PI / 3

/**
 * Prism across the belt (`halfWidth`) whose underside is the arc, its lowest point `depth` under the
 * shape's origin; its top is the chord between the arc's ends.
 */
const beltArc = (rapier: WheelProbeApi, halfWidth: number, depth: number): ConvexPolyhedron => {
  const v: number[] = []
  for (let a = -ARC_REACH; a <= ARC_REACH + 1e-9; a += ARC_STEP) {
    const z = BELT_RADIUS * Math.sin(a)
    const y = -depth + BELT_RADIUS * (1 - Math.cos(a))
    v.push(-halfWidth, y, z, halfWidth, y, z)
  }
  return new rapier.ConvexPolyhedron(new Float32Array(v), null)
}
/** Facets of a full turn of the idler's and the sprocket's outlines in a track's solid hull. */
const HULL_FACETS = 12
/**
 * The hull covers the drums from this angle above their axles (rad) over their tops: below, the belt
 * round their faces is driven and climbs what it meets (the end runs' sweeps); a solid hull there would
 * stop the tracks dead in a dip's rising side.
 */
const HULL_FROM = Math.PI / 4
/** The belt's thickness round the idler and the sprocket. */
const BELT_THICKNESS = 0.05

/**
 * A track's solid hull, chassis space: its side outline over the idler's and the sprocket's tops (see
 * `HULL_FROM`) and along the top run, across the belt's width, never below the road wheels' bottoms at
 * full bump. It stops what the belt sweeps cannot see: a wall or a step's face met side on, a log or a
 * step as high as the drums' tops. Lower, the sweeps alone carry the tracks.
 */
const trackHull = (rapier: WheelProbeApi, spec: TrackedSpec, side: -1 | 1) => {
  const x = (side * spec.track) / 2
  const hw = spec.wheelWidth / 2
  const floor = spec.mountHeight - spec.wheelRadius
  const v: number[] = []
  const point = (y: number, z: number) => v.push(x - hw, Math.max(y, floor), z, x + hw, Math.max(y, floor), z)
  for (const drum of [spec.idler, spec.sprocket])
    for (let k = 0; k <= HULL_FACETS / 4; k++) {
      const a = HULL_FROM + (k / (HULL_FACETS / 4)) * (Math.PI - 2 * HULL_FROM)
      const r = drum.radius + BELT_THICKNESS
      point(drum.y + r * Math.sin(a), drum.z + r * Math.cos(a))
    }
  return rapier.ColliderDesc.convexHull(new Float32Array(v))
}

/** The end runs start this far above the road wheel's underside: on flat ground the flat stretch carries it. */
const RUN_LIFT = 0.02
/** An end run takes over only on something standing this far above the ground the flat stretch rests on. */
const RUN_OBSTACLE = 0.03

/**
 * An inclined belt run at one end, from the end road wheel's underside up past the front or the rear drum: its slab, its pitch, and its center relative to the road wheel's hub (chassis y, z).
 */
interface EndRun {
  probe: BeltProbe
  pitch: Quat
  dy: number
  dz: number
  /** The run's underside normal, chassis space (up and away from the end). */
  normal: Vec3
}

/** Fastest a bogie's pivot or a rigid track frame is taken to stroke (m/s, rad/s): a massless part would jump. */
const MAX_PIVOT_SPEED = 2.5
const MAX_FRAME_SPEED = 0.4
/** Equalizer bar: its rubber stops' rate (moment per radian past the stop, in the balance's m² units), their travel, the frames' lag (s). */
const STOP_RATE = 4
const STOP_TRAVEL = 0.02
const FRAME_TAU = 0.3
/** Most an obstacle's flank leans the belt's support away from the body's up, in radians. */
const MAX_LEAN = 0.6

/** `surface` (unit), leaned at most `MAX_LEAN` away from `up` (unit). */
const leanBack = (surface: Vec3, up: Vec3): Vec3 => {
  const c = dot(surface, up)
  if (c >= Math.cos(MAX_LEAN)) return surface
  // Its part across `up`, rescaled to the largest lean.
  const across = sub(surface, scale(up, c))
  const l = Math.hypot(across.x, across.y, across.z)
  if (l < 1e-6) return up
  return add(scale(up, Math.cos(MAX_LEAN)), scale(across, Math.sin(MAX_LEAN) / l))
}
/** Torsion: what an arm without a damper still damps (its bushings' friction), relative to the tuning. */
const ARM_FRICTION = 0.2
/** Bisection steps balancing the equalizer bar: its angle to about 0.01 mrad. */
const FRAME_ITERATIONS = 20

const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const normalize = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z)
  return l > 1e-9 ? scale(a, 1 / l) : a
}

/**
 * Tracked vehicle: each road wheel is a sprung contact (see `SprungVehicle`) where the belt meets the
 * ground. A hydrostatic motor per side drives its belt at the commanded speed (see `HydrostaticDrive`),
 * and the vehicle turns by running the belts at different speeds: the patches skid sideways, which
 * the friction ellipse of `solveTrack` resists (the turning resistance of a tracked vehicle).
 */
export class TrackedVehicle extends SprungVehicle<TrackedSpec> {
  readonly drivetrain: TrackDrive
  /** Fixed: tracks steer by skidding. The cockpit's lead angle stays centered. */
  readonly steering: Steering
  readonly tirePressure = NOMINAL_PRESSURE
  /** Actual belt speed per side (left, right), in m/s, as of the last step: rendering. */
  readonly trackSpeed: [number, number] = [0, 0]
  /**
   * Per road wheel, chassis space (z, y): where its flat stretch of belt last touched the ground, or NaN
   * off it or up a run. Off the hub (a log between two road wheels), the belt is drawn over it.
   */
  readonly beltTouch: Float32Array
  private readonly sideLoad: [number, number] = [0, 0]
  private readonly pushed: [number, number] = [0, 0]
  private readonly ground: [number, number] = [0, 0]
  private readonly touching: [number, number] = [0, 0]
  private readonly slipping: [boolean, boolean] = [false, false]
  private loadsReady = false
  /** Stretch of belt under each road wheel, rounded up toward its neighbors (see `BELT_RADIUS`). */
  private readonly flat: BeltProbe
  /** Each track's solid hull (see `trackHull`). */
  private readonly hulls: Collider[] = []
  private readonly hullWorld: World
  /** Inclined runs up to the front and the rear drum. */
  private readonly front: EndRun
  private readonly rear: EndRun
  private readonly lastAxle: number
  /** Torsion: each axle's damper rate relative to the tuning's (0 where none). */
  private readonly damping: number[]
  /** Bogies, per beam (pair · 2 + side, 0 left): its pivot's spring length, its last one, its stroke speed. */
  readonly pivotLength: number[] = []
  private readonly prevPivot: (number | null)[] = []
  private readonly pivotRate: number[] = []
  /** Bogies, per wheel: its share of its beam's spring (1 with both wheels down, 2 alone). */
  private readonly beamShare: number[]
  /** Rigid frames: the equalizer bar's angle (rad), the left frame's nose up when positive, the right's down. */
  frameAngle = 0
  /** Rigid frames, per wheel: its distance ahead of the frame's hinge, in meters. */
  private readonly lever: number[]

  constructor(world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: TrackedSpec, tuning: VehicleTuning) {
    super(world, rapier, chassis, spec, tuning)
    const t = spec.transmission
    this.drivetrain =
      t.kind === 'hydrostatic' ? new HydrostaticDrive(t, spec.gearbox, this.wheels.length, spec.track) : new MechanicalTrackDrive(t, spec.gearbox, this.wheels.length, spec.track)
    this.steering = new Steering(spec, this.wheels)
    // The belt slabs find what lies under or ahead of the tracks: no wheel-shaped overlap checks.
    this.guarded.fill(false)
    this.bumpPushOut = 8
    this.lastAxle = spec.axles.length - 1
    this.beltTouch = new Float32Array(this.wheels.length * 2).fill(NaN)
    const zs = spec.axles.map((a) => a.z)
    const susp = spec.suspension
    if (susp.kind === 'torsion') {
      // The hub drops forward along its arc's tangent at rest; it rests where a coil-over's would.
      const c = Math.cos(susp.armAngle)
      const sn = Math.sin(susp.armAngle)
      this.wheels.forEach((w, i) => {
        this.droop[i] = { x: 0, y: -c, z: -sn }
        w.mount.y = spec.mountHeight - tuning.restLength * (1 - c)
        w.mount.z = zs[w.axle]! + sn * tuning.restLength
      })
    }
    // Torsion: the dampers' work shared among the damped stations, the others' arms only rubbing.
    const damped = susp.kind === 'torsion' ? susp.damped.length : zs.length
    const shared = (zs.length - ARM_FRICTION * (zs.length - damped)) / damped
    this.damping = zs.map((_, a) => (susp.kind !== 'torsion' ? 1 : susp.damped.includes(a) ? shared : ARM_FRICTION))
    this.beamShare = this.wheels.map(() => 1)
    if (spec.bogies) {
      if (zs.length % 2 !== 0 || susp.kind === 'rigid') throw new Error(`${spec.name}: bogies pair an even number of sprung axles`)
      for (let k = 0; k < zs.length; k++) {
        this.pivotLength.push(tuning.restLength)
        this.prevPivot.push(null)
        this.pivotRate.push(0)
      }
    }
    this.lever = this.wheels.map((w) => (susp.kind === 'rigid' ? susp.pivotZ - zs[w.axle]! : 0))
    const halfWidth = spec.wheelWidth / 2
    this.flat = new BeltProbe(world, rapier, beltArc(rapier, halfWidth, SLAB_HALF_THICKNESS), SLAB_HALF_THICKNESS)
    const bottom = spec.mountHeight - tuning.restLength - spec.wheelRadius
    const endRun = (end: { y: number; z: number; radius: number }, z: number, dir: -1 | 1): EndRun => {
      const run = Math.abs(end.z - z)
      const angle = Math.atan2(end.y - end.radius - bottom, run)
      // Past the drum's underside by its radius: up its face, as far as the belt wraps round it.
      const length = Math.hypot(run, end.y - end.radius - bottom) + end.radius
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      // Underside line from the road wheel's bottom (dy = -r) along (dz = dir·c, dy = s); the slab sits
      // its half thickness above it, along the underside's upward normal (dz = -dir·s, dy = c).
      const h = SLAB_HALF_THICKNESS
      return {
        probe: new BeltProbe(world, rapier, new rapier.Cuboid(halfWidth, h, length / 2), h),
        pitch: { x: Math.sin((-dir * angle) / 2), y: 0, z: 0, w: Math.cos((-dir * angle) / 2) },
        dy: -spec.wheelRadius + RUN_LIFT + (s * length) / 2 + c * h,
        dz: (dir * c * length) / 2 - dir * s * h,
        normal: { x: 0, y: c, z: -dir * s },
      }
    }
    const ends = trackEnds(spec)
    this.front = endRun(ends.front, zs[0]!, -1)
    this.rear = endRun(ends.rear, zs[this.lastAxle]!, 1)
    this.hullWorld = world
    for (const side of [-1, 1] as const) {
      const hull = trackHull(rapier, spec, side)
      if (hull) this.hulls.push(world.createCollider(hull.setDensity(0).setFriction(0.3).setCollisionGroups(((1 << CHASSIS_GROUP) << 16) | 0xffff), chassis))
    }
  }

  /**
   * The belt under road wheel `i`: the highest ground under its flat stretch, or for an end wheel the
   * inclined run ahead (behind) if it lifts more. The road wheel then carries it on its spring; a log met
   * by an inclined run pushes the track up and back along the run, which climbs it.
   */
  protected sense(i: number, mount: Vec3, _up: Vec3, _down: Vec3, longest: number): GroundContact | null {
    const { chassis, spec } = this
    const q = chassis.rotation()
    const r = spec.wheelRadius
    // Swept straight down the body: Rapier sweeps slanted shapes centimeters off. A slanted stroke (a
    // trailing arm's) is then read from the drop, the hub held where its stroke left it last step,
    // along the body (it barely moves per step).
    const droop = this.droop[i]!
    const slant = -droop.y
    const up = rotate(q, UP)
    const down = scale(up, -1)
    const column = add(mount, rotate(q, { x: 0, y: 0, z: droop.z * this.wheelStates[i]!.suspensionLength }))
    // The slabs start with the hub one radius above the mount, as a wheel's sweep would.
    const hubStart = add(column, scale(up, r))
    const reach = longest * slant + r
    const flatStart = add(hubStart, scale(up, -(r - SLAB_HALF_THICKNESS)))
    const flat = this.flat.cast(flatStart, q, down, reach, chassis)
    let drop = flat ? flat.distance - r : Infinity
    let hit = flat
    // The belt's underside under the hub, `d` down from the mount.
    const underHub = (d: number): Vec3 => add(column, scale(down, d + r))
    // Resting flat: along the ground's normal; on an obstacle under the belt: along its flank's, leaned
    // back at most `MAX_LEAN` (climbing it costs the drive work, the way a run's slope does).
    let normal = flat ? (flat.normal ?? leanBack(flat.surface, up)) : up
    let onRun = false
    const axle = this.wheels[i]!.axle
    const end = axle === 0 ? this.front : axle === this.lastAxle ? this.rear : null
    if (end) {
      const offset = rotate(q, { x: 0, y: end.dy, z: end.dz })
      const rot = mulQuat(q, end.pitch)
      const ramp = end.probe.cast(add(hubStart, offset), rot, down, reach, chassis)
      // Pitching nose down, the run would dip into the very ground the belt rests on: not an obstacle.
      const above = ramp && flat?.normal ? dot(sub(ramp.point, underHub(drop)), flat.normal) : Infinity
      if (ramp && above > RUN_OBSTACLE && ramp.distance - r - RUN_LIFT < drop) {
        drop = ramp.distance - r - RUN_LIFT
        hit = ramp
        normal = rotate(q, end.normal)
        onRun = true
      }
    }
    this.touch(i, onRun ? null : hit)
    if (!hit) return null
    const length = Math.min(drop / slant, longest)
    // On the flat the road wheel carries the belt straight under its hub; up a run, where it meets the obstacle.
    const point = onRun ? hit.point : underHub(length * slant)
    return { length, point, normal, wall: null, body: hit.body }
  }

  dispose(): void {
    super.dispose()
    for (const c of this.hulls) if (this.hullWorld.getCollider(c.handle)) this.hullWorld.removeCollider(c, false)
    this.hulls.length = 0
  }

  /** Records where wheel `i`'s flat stretch touched the ground (see `beltTouch`), chassis space. */
  private touch(i: number, hit: { point: Vec3 } | null): void {
    if (!hit) {
      this.beltTouch[i * 2] = this.beltTouch[i * 2 + 1] = NaN
      return
    }
    const t = this.chassis.translation()
    const q = this.chassis.rotation()
    const local = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, sub(hit.point, t))
    this.beltTouch[i * 2] = local.z
    this.beltTouch[i * 2 + 1] = local.y
  }

  /** A rigid frame lifts wheel `i` this far at the equalizer's angle `angle` (left noses up when positive). */
  private rise(i: number, angle: number): number {
    return -this.wheels[i]!.side * this.lever[i]! * Math.sin(angle)
  }

  protected linkContacts(tuning: VehicleTuning, dt: number): void {
    if (this.spec.bogies) this.linkBogies(this.spec.bogies.swing, tuning, dt)
    else if (this.spec.suspension.kind === 'rigid') this.linkFrames(this.spec.suspension.maxAngle, tuning, dt)
  }

  /**
   * Each beam rests on both its wheels while their grounds lie within twice its swing of each other,
   * its pivot halfway; else on the higher one alone, the other hanging at the beam's stop.
   */
  private linkBogies(swing: number, tuning: VehicleTuning, dt: number): void {
    const { hits, wheelStates } = this
    const longest = tuning.restLength + tuning.maxTravel
    for (let k = 0; k < this.pivotLength.length; k++) {
      const pair = k >> 1
      const i = pair * 4 + (k & 1)
      const j = i + 2
      const li = hits[i]?.length ?? Infinity
      const lj = hits[j]?.length ?? Infinity
      if (li === Infinity && lj === Infinity) {
        this.prevPivot[k] = null
        continue
      }
      let pivot: number
      this.beamShare[i] = this.beamShare[j] = 1
      if (Math.abs(lj - li) <= 2 * swing) pivot = (li + lj) / 2
      else {
        // The beam at its stop: the lower ground's wheel hangs above it.
        const [down, up] = li < lj ? [i, j] : [j, i]
        pivot = Math.min(li, lj) + swing
        hits[up] = null
        wheelStates[up]!.suspensionLength = Math.min(pivot + swing, longest)
        this.beamShare[down] = 2
      }
      const prev = this.prevPivot[k]
      this.pivotRate[k] = prev == null ? 0 : clamp((pivot - prev) / dt, -MAX_PIVOT_SPEED, MAX_PIVOT_SPEED)
      this.prevPivot[k] = pivot
      this.pivotLength[k] = pivot
    }
  }

  /**
   * The equalizer bar is free: it settles where both frames press the ground with the same moment
   * about their hinges (the bar's ends push alike). Wheels whose ground lies below their frame hang.
   */
  private linkFrames(maxAngle: number, tuning: VehicleTuning, dt: number): void {
    const { hits, wheels, wheelStates } = this
    const rest = tuning.restLength
    // Left moment minus right, about the hinges: falls as the angle grows (left noses lift off).
    const imbalance = (angle: number): number => {
      let m = 0
      for (let i = 0; i < wheels.length; i++) {
        const h = hits[i]
        if (!h) continue
        const press = rest - this.rise(i, angle) - h.length
        if (press > 0) m -= wheels[i]!.side * this.lever[i]! * press
      }
      return m
    }
    // Past its stops the bar squashes rubber pads: a moment against it that grows with the overshoot.
    const balance = (angle: number): number => imbalance(angle) - STOP_RATE * Math.sign(angle) * Math.max(0, Math.abs(angle) - maxAngle)
    // Welded frames (no equalizer) stay square to the chassis: no stop travel either.
    const reach = maxAngle > 0 ? maxAngle + STOP_TRAVEL : 0
    let target: number
    if (balance(-reach) <= 0) target = -reach
    else if (balance(reach) >= 0) target = reach
    else {
      let lo = -reach
      let hi = reach
      for (let n = 0; n < FRAME_ITERATIONS; n++) {
        const mid = (lo + hi) / 2
        if (balance(mid) > 0) lo = mid
        else hi = mid
      }
      target = (lo + hi) / 2
    }
    // The frames' own inertia: the bar eases toward its balance instead of snapping to it.
    const eased = (target - this.frameAngle) * (1 - Math.exp(-dt / FRAME_TAU))
    this.frameAngle += clamp(eased, -MAX_FRAME_SPEED * dt, MAX_FRAME_SPEED * dt)
    for (let i = 0; i < wheels.length; i++) {
      const frame = rest - this.rise(i, this.frameAngle)
      if (hits[i] && hits[i]!.length <= frame) continue
      hits[i] = null
      wheelStates[i]!.suspensionLength = frame
    }
  }

  protected suspensionLoad(i: number, length: number, rate: number, tuning: VehicleTuning): number {
    const { spec } = this
    const axle = this.wheels[i]!.axle
    const scale = this.springScale[axle]! * spec.mass
    const shortest = tuning.restLength - tuning.maxTravel
    if (spec.bogies) {
      const k = (axle >> 1) * 2 + (this.wheels[i]!.side < 0 ? 0 : 1)
      return Math.max(0, springAccel(Math.max(this.pivotLength[k]!, shortest), this.pivotRate[k]!, tuning, true) * scale * this.beamShare[i]!)
    }
    switch (spec.suspension.kind) {
      case 'torsion':
        return Math.max(0, springAccel(Math.max(length, shortest), rate * this.damping[axle]!, tuning, true, rate) * scale)
      case 'rigid':
        // The pads squash between the ground and where the frame holds the wheel.
        return Math.max(0, springAccel(length + this.rise(i, this.frameAngle), rate, tuning, true) * scale)
      case 'coil':
        return super.suspensionLoad(i, length, rate, tuning)
    }
  }

  protected massChanged(): void {
    // The drive is a speed servo: its caps do not depend on the mass it moves.
  }

  protected drive(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.drivetrain.update(input, dt, this.forwardSpeed(), tuning, this.chassis.mass())
    // The cab's wheel follows the steering stick, though no wheel turns.
    this.steering.lead = this.drivetrain.steer * tuning.maxSteer
    this.hold.update(this.forwardSpeed(), !this.drivetrain.holding || input.freeRolling === true, this.drivetrain.braked)
    this.sink = 0
    this.loadsReady = false
    for (let side = 0; side < 2; side++) {
      this.pushed[side] = 0
      this.ground[side] = 0
      this.touching[side] = 0
      this.slipping[side] = false
    }
  }

  /** Each side's ground load this step, once the supports are in: shares the motor's cap by load. */
  private sumLoads(): void {
    this.sideLoad[0] = this.sideLoad[1] = 0
    for (let i = 0; i < this.wheels.length; i++) {
      const s = this.wheelStates[i]!
      if (s.inContact) this.sideLoad[this.wheels[i]!.side < 0 ? 0 : 1] += s.load
    }
    this.loadsReady = true
  }

  protected grip(i: number, support: Support, ground: Vec3 | null, hold: Vec3 | null, massShare: number, _input: DriveInput, tuning: VehicleTuning, dt: number): number {
    if (!this.loadsReady) this.sumLoads()
    const { chassis, drivetrain } = this
    const side = this.wheels[i]!.side < 0 ? 0 : 1
    const n = support.normal
    const q = chassis.rotation()
    const heading = rotate(q, FORWARD)
    const fwd = normalize(sub(heading, scale(n, dot(heading, n))))
    const lat = normalize(cross(fwd, n))
    const abs = chassis.velocityAtPoint(support.point as Vector)
    const raw = ground ? sub(abs, ground) : abs
    const v = hold ? sub(raw, hold) : raw
    const vLong = dot(v, fwd)
    const share = this.sideLoad[side]! > 0 ? support.load / this.sideLoad[side]! : 0
    const out = solveTrack({
      load: support.load,
      vLong,
      vLat: dot(v, lat),
      gLong: dot(GRAVITY, fwd),
      gLat: dot(GRAVITY, lat),
      belt: drivetrain.holding ? 0 : drivetrain.belt[side]!,
      cap: drivetrain.cap[side]! * share,
      push: drivetrain.push[side]! * share,
      massShare,
      friction: tuning.frictionSlip,
      sideFriction: tuning.frictionSlip * SIDE_GRIP,
      // Belts flexing round the wheels and grousers in the ground: more losses the faster they run.
      rolling: TRACK_ROLLING + TRACK_ROLLING_SPEED * Math.abs(vLong),
      dt,
    })
    chassis.applyImpulseAtPoint(scale(fwd, out.longImpulse), support.point, true)
    const up = rotate(q, UP)
    chassis.applyImpulseAtPoint(scale(lat, out.latImpulse), add(support.point, scale(up, tuning.rollCenter)), true)
    const force = out.driveImpulse / dt
    drivetrain.force[i] = force
    this.pushed[side] += force
    const rawLong = dot(raw, fwd)
    this.ground[side] += rawLong
    this.touching[side]++
    if (out.slipping) this.slipping[side] = true
    // The road wheels roll on the belt, which lies still on the ground unless it slips.
    return (hold ? 0 : rawLong) / this.spec.wheelRadius
  }

  protected afterGrip(dt: number): void {
    const d = this.drivetrain
    for (let side = 0; side < 2; side++) {
      const count = this.touching[side]!
      this.ground[side] = count > 0 ? this.ground[side]! / count : d.belt[side]!
      // A slipping (or airborne) belt runs at its command; a gripping one at the ground's speed.
      this.trackSpeed[side] = d.holding ? 0 : count === 0 || this.slipping[side] ? d.belt[side]! : this.ground[side]!
    }
    for (let i = 0; i < this.wheels.length; i++) if (!this.wheelStates[i]!.inContact) d.force[i] = 0
    d.report(this.pushed, this.ground, this.slipping[0] || this.slipping[1], dt)
  }

  protected resetDrive(): void {
    this.drivetrain.reset()
    this.prevPivot.fill(null)
    this.frameAngle = 0
    this.trackSpeed[0] = this.trackSpeed[1] = 0
  }
}
