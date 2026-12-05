import type { ConvexPolyhedron, RigidBody, Vector, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { dot, mulQuat, rotate, type Quat } from './attitude'
import { BeltProbe } from './beltProbe'
import type { DriveInput } from './driveLogic'
import { HydrostaticDrive } from './hydrostatic'
import { SprungVehicle, type GroundContact, type Support } from './sprungVehicle'
import { Steering } from './steering'
import { add, scale, sub } from './tireContact'
import { solveTrack } from './trackContact'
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
/** The end runs start this far above the road wheel's underside: on flat ground the flat stretch carries it. */
const RUN_LIFT = 0.02
/** An end run takes over only on something standing this far above the ground the flat stretch rests on. */
const RUN_OBSTACLE = 0.03

/**
 * An inclined belt run at one end, from the end road wheel's underside up past the idler (front) or
 * the sprocket (rear): its slab, its pitch, and its center relative to the road wheel's hub (chassis y, z).
 */
interface EndRun {
  probe: BeltProbe
  pitch: Quat
  dy: number
  dz: number
  /** The run's underside normal, chassis space (up and away from the end). */
  normal: Vec3
}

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
  readonly drivetrain: HydrostaticDrive
  /** Fixed: tracks steer by skidding. The cockpit's lead angle stays centered. */
  readonly steering: Steering
  readonly tirePressure = NOMINAL_PRESSURE
  /** Actual belt speed per side (left, right), in m/s, as of the last step: rendering. */
  readonly trackSpeed: [number, number] = [0, 0]
  private readonly sideLoad: [number, number] = [0, 0]
  private readonly pushed: [number, number] = [0, 0]
  private readonly ground: [number, number] = [0, 0]
  private readonly touching: [number, number] = [0, 0]
  private readonly slipping: [boolean, boolean] = [false, false]
  private loadsReady = false
  /** Stretch of belt under each road wheel, rounded up toward its neighbors (see `BELT_RADIUS`). */
  private readonly flat: BeltProbe
  /** Inclined runs up to the idler (front) and the sprocket (rear). */
  private readonly front: EndRun
  private readonly rear: EndRun
  private readonly lastAxle: number

  constructor(world: World, rapier: WheelProbeApi, chassis: RigidBody, spec: TrackedSpec, tuning: VehicleTuning) {
    super(world, rapier, chassis, spec, tuning)
    this.drivetrain = new HydrostaticDrive(spec.hydrostatic, spec.gearbox, this.wheels.length)
    this.steering = new Steering(spec, this.wheels)
    // The belt slabs find what lies under or ahead of the tracks: no wheel-shaped overlap checks.
    this.guarded.fill(false)
    this.bumpPushOut = 8
    this.lastAxle = spec.axles.length - 1
    const zs = spec.axles.map((a) => a.z)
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
    this.front = endRun(spec.idler, zs[0]!, -1)
    this.rear = endRun(spec.sprocket, zs[this.lastAxle]!, 1)
  }

  /**
   * The belt under road wheel `i`: the highest ground under its flat stretch, or for an end wheel the
   * inclined run ahead (behind) if it lifts more. The road wheel then carries it on its spring; a log met
   * by an inclined run pushes the track up and back along the run, which climbs it.
   */
  protected sense(i: number, mount: Vec3, up: Vec3, down: Vec3, longest: number): GroundContact | null {
    const { chassis, spec } = this
    const q = chassis.rotation()
    const r = spec.wheelRadius
    // The slabs start with the hub one radius above the mount, as a wheel's sweep would.
    const hubStart = add(mount, scale(up, r))
    const reach = longest + r
    const flatStart = add(hubStart, scale(up, -(r - SLAB_HALF_THICKNESS)))
    const flat = this.flat.cast(flatStart, q, down, reach, chassis)
    let length = flat ? flat.distance - r : Infinity
    let hit = flat
    // Resting flat: along the ground's normal; on an obstacle under the belt: straight up the suspension.
    let normal = flat?.normal ?? up
    let onRun = false
    const axle = this.wheels[i]!.axle
    const end = axle === 0 ? this.front : axle === this.lastAxle ? this.rear : null
    if (end) {
      const offset = rotate(q, { x: 0, y: end.dy, z: end.dz })
      const rot = mulQuat(q, end.pitch)
      const ramp = end.probe.cast(add(hubStart, offset), rot, down, reach, chassis)
      // Pitching nose down, the run would dip into the very ground the belt rests on: not an obstacle.
      const above = ramp && flat?.normal ? dot(sub(ramp.point, add(mount, scale(down, length + r))), flat.normal) : Infinity
      if (ramp && above > RUN_OBSTACLE && ramp.distance - r - RUN_LIFT < length) {
        length = ramp.distance - r - RUN_LIFT
        hit = ramp
        normal = rotate(q, end.normal)
        onRun = true
      }
    }
    if (!hit) return null
    length = Math.min(length, longest)
    // On the flat the road wheel carries the belt straight under its hub; up a run, where it meets the obstacle.
    const point = onRun ? hit.point : add(mount, scale(down, length + r))
    return { length, point, normal, wall: null, body: hit.body }
  }

  protected massChanged(): void {
    // The drive is a speed servo: its caps do not depend on the mass it moves.
  }

  protected drive(input: DriveInput, tuning: VehicleTuning, dt: number): void {
    this.drivetrain.update(input, dt)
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
      massShare,
      friction: tuning.frictionSlip,
      sideFriction: tuning.frictionSlip * SIDE_GRIP,
      rolling: TRACK_ROLLING,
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
    this.trackSpeed[0] = this.trackSpeed[1] = 0
  }
}
