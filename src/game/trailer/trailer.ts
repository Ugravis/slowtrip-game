import type { Collider, ImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { TRAILER_COLLIDER_GROUPS } from '@/game/physics/groups'
import { toWorld } from '@/game/vehicle/attitude'
import { IndependentVehicle, type DriveInput, type VehicleTuning } from '@/game/vehicle'
import type { WheelProbeApi } from '@/game/vehicle/wheelProbe'
import { followTrailer, measureDrops, releaseVehicle, strapPoints, strapVehicle, type StrappableSim, type StrappedVehicle } from './carrier'
import { alignToHitch, drawbarSetting, trailerPedal } from './coupling'
import { createCouplingJoint, type JointApi } from './joint'
import { Ramps, type GroundProbe, type RampCollider } from './ramps'
import { couplerLoad, type TrailerSpec } from './trailerConfig'

const ZERO = { x: 0, y: 0, z: 0 }

/** The vehicle a trailer is coupled to: its chassis and the hitch point used (chassis space). */
export interface Tractor<Id> {
  id: Id
  chassis: RigidBody
  hitch: Vec3
}

/**
 * A trailer in the world: its engineless simulation, the stands holding its front up while parked,
 * and the joint to the vehicle towing it. Its brakes follow the towing vehicle's pedal (`step`).
 */
export class Trailer<Id = string, Load = Id> {
  readonly sim: IndependentVehicle
  private joint: ImpulseJoint | null = null
  tractor: Tractor<Id> | null = null
  /** How far an adjustable drawbar's eye is set above its built height, in meters (0 uncoupled). */
  drawbarOffset = 0
  /** Static load on the coupler with the current payload, in kg (see `couplerLoad`). */
  staticLoad: number
  /** What it carries, in kg: goods and strapped vehicles. */
  payloadMass = 0
  /** Center of that payload, chassis space. */
  readonly payloadCenter: Vec3 = { x: 0, y: 0, z: 0 }
  /** Bumped whenever the payload changes: the towing vehicle re-reads it. */
  loadVersion = 0
  /** A vehicle carrier's ramps; null on other trailers. */
  readonly ramps: Ramps | null
  /** Vehicles (and trailers) strapped on its deck. */
  readonly strapped: StrappedVehicle<Load>[] = []
  private goodsMass = 0
  private readonly goodsCenter: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly input: DriveInput = { throttle: 0, steer: 0, handbrake: true, engineOn: false }
  /** Axle group center at the spring mounts, chassis space: what the trailer pitches about when coupled. */
  private readonly pivot: Vec3

  constructor(
    private readonly world: World,
    private readonly rapier: WheelProbeApi & JointApi,
    chassis: RigidBody,
    readonly spec: TrailerSpec,
    readonly tuning: VehicleTuning,
    private readonly stands: readonly Collider[],
    rampColliders: readonly RampCollider[] = [],
  ) {
    this.sim = new IndependentVehicle(world, rapier, chassis, spec, tuning)
    const z = spec.axles.reduce((s, a) => s + a.z, 0) / spec.axles.length
    this.pivot = { x: 0, y: spec.mountHeight - tuning.restLength, z }
    this.staticLoad = couplerLoad(spec, 0, spec.centerOfMass)
    this.ramps = spec.carrier ? new Ramps(spec.carrier.ramps, rampColliders) : null
  }

  /** Puts `mass` kg of goods centered at `center` (chassis space) on board: its springs rated for the full load. */
  setPayload(mass: number, center: Vec3): void {
    this.goodsMass = mass
    Object.assign(this.goodsCenter, center)
    this.applyLoad()
  }

  /** Overloaded: more on board than a carrier's rated payload. */
  get overloaded(): boolean {
    const capacity = this.spec.carrier?.capacity
    return capacity !== undefined && this.payloadMass > capacity
  }

  /**
   * Goods and strapped vehicles, as one load: body mass, balance, the coupler's share. Springs rated
   * for a carrier's capacity: overloaded, it sags past it.
   */
  private applyLoad(): void {
    let mass = this.goodsMass
    const c = this.payloadCenter
    c.x = this.goodsCenter.x * mass
    c.y = this.goodsCenter.y * mass
    c.z = this.goodsCenter.z * mass
    for (const v of this.strapped) {
      mass += v.mass
      c.x += v.center.x * v.mass
      c.y += v.center.y * v.mass
      c.z += v.center.z * v.mass
    }
    if (mass > 0) {
      c.x /= mass
      c.y /= mass
      c.z /= mass
    } else Object.assign(c, this.goodsCenter)
    const capacity = this.spec.carrier?.capacity
    const leveling = capacity !== undefined && mass > capacity ? capacity / mass : 1
    this.sim.setPayload(mass, c, leveling)
    this.payloadMass = mass
    this.staticLoad = couplerLoad(this.spec, mass, c)
    this.loadVersion++
    this.chassis.wakeUp()
  }

  /**
   * Straps a vehicle standing on the deck (its `bodies`, the chassis first, `mass` its weight, load
   * included); `sim`, its simulation, places the straps on its wheels, down to the deck.
   */
  strap(id: Load, bodies: readonly RigidBody[], mass: number, sim?: StrappableSim): void {
    if (this.strapped.some((v) => v.id === id)) return
    const frame = { position: this.chassis.translation(), rotation: this.chassis.rotation() }
    const straps = sim ? strapPoints(frame, sim) : []
    if (sim) measureDrops(straps, sim, this.deckProbe)
    this.strapped.push(strapVehicle(id, bodies, mass, this.chassis, straps))
    this.applyLoad()
  }

  /** Releases one strapped vehicle (`id`), or all of them. */
  unstrap(id?: Load): void {
    let changed = false
    for (let i = this.strapped.length - 1; i >= 0; i--) {
      const v = this.strapped[i]!
      if (id !== undefined && v.id !== id) continue
      releaseVehicle(v, this.chassis)
      this.strapped.splice(i, 1)
      changed = true
    }
    if (changed) this.applyLoad()
  }

  /** This trailer's own surface under a world point, straight down (deck, ramps, gooseneck): its world height. */
  private readonly deckProbe = (x: number, y: number, z: number): number | null => {
    const ray = new this.rapier.Ray({ x, y, z }, { x: 0, y: -1, z: 0 })
    const own = this.chassis.handle
    const hit = this.world.castRay(ray, 4, true, undefined, undefined, undefined, undefined, (c) => c.parent()?.handle === own)
    return hit ? y - hit.timeOfImpact : null
  }

  /** After the world stepped: the strapped vehicles move with the deck. */
  carry(): void {
    for (const v of this.strapped) followTrailer(v, this.chassis)
  }

  /**
   * Coupled, hands the coupler's static load from the trailer to its tractor up front, each physics
   * step before either simulation steps: equal and opposite pushes, the joint left with what moves.
   * Otherwise each one's suspension, rated for that load, pitches its body within its own step until
   * the joint catches up, and the tires read that pitch as rolling: a stopped heavy train creeps on.
   */
  preload(dt: number): void {
    const tractor = this.tractor
    if (!tractor) return
    const impulse = this.staticLoad * 9.81 * dt
    const at = this.couplerPoint()
    tractor.chassis.applyImpulseAtPoint({ x: 0, y: -impulse, z: 0 }, at, true)
    this.chassis.applyImpulseAtPoint({ x: 0, y: impulse, z: 0 }, at, true)
  }

  get chassis(): RigidBody {
    return this.sim.chassis
  }

  /** Coupler position in the world: an adjustable drawbar's eye where it is set. */
  couplerPoint(): Vec3 {
    const m = this.spec.coupler.mount
    return toWorld(this.chassis.translation(), this.chassis.rotation(), { x: m.x, y: m.y + this.drawbarOffset, z: m.z })
  }

  /** Couples to `tractor`: the trailer is brought onto the hitch, its stands cranked up, the joint made. */
  couple(tractor: Tractor<Id>): void {
    if (this.joint) this.uncouple()
    const target = toWorld(tractor.chassis.translation(), tractor.chassis.rotation(), tractor.hitch)
    const now = { position: this.chassis.translation(), rotation: this.chassis.rotation() }
    const built = this.spec.coupler.mount
    // An adjustable drawbar is set to the hitch's height first: the trailer then rides level.
    this.drawbarOffset = drawbarSetting(now, built, this.pivot, target, this.spec.coupler.drawbarRange ?? 0)
    const coupler = { x: built.x, y: built.y + this.drawbarOffset, z: built.z }
    const pose = alignToHitch(now, coupler, this.pivot, target)
    this.chassis.setTranslation(pose.position, true)
    this.chassis.setRotation(pose.rotation, true)
    // Whatever speed it had (the bump of a reversing tractor) would jerk the joint.
    this.chassis.setLinvel(tractor.chassis.linvel(), true)
    this.chassis.setAngvel(ZERO, true)
    this.setStands(false)
    this.joint = createCouplingJoint(this.world, this.rapier, tractor.chassis, tractor.hitch, this.chassis, coupler, this.spec.coupler.kind)
    this.tractor = tractor
    tractor.chassis.wakeUp()
  }

  /** Uncouples: the stands come down and the parking brake goes on. */
  uncouple(): void {
    if (this.joint) this.world.removeImpulseJoint(this.joint, true)
    this.joint = null
    this.tractor?.chassis.wakeUp()
    this.tractor = null
    this.drawbarOffset = 0
    this.setStands(true)
    this.chassis.wakeUp()
  }

  /**
   * One physics step, before the world steps. `brake`: the towing vehicle's overrun brake, 0 to 1
   * (see `trailerBrake`); `handbrake`: the parking brake, on whenever uncoupled; `towing`: the
   * towing vehicle rolls or pulls; `ground`: what a carrier's ramps rest on.
   */
  step(brake: number, handbrake: boolean, dt: number, towing = true, ground: GroundProbe | null = null): void {
    this.ramps?.step(dt, this.chassis.translation(), this.chassis.rotation(), ground)
    const coupled = this.tractor !== null
    this.input.handbrake = handbrake || !coupled
    // Pulled, off the brakes, it rolls freely: anchored, it would hold its tractor back. Standing
    // with it, it holds still too: otherwise the joint's jitter turns its wheels and the tractor's.
    this.input.freeRolling = coupled && towing && !handbrake && brake === 0
    this.input.throttle = coupled ? trailerPedal(brake, this.sim.forwardSpeed()) : 0
    this.sim.step(this.input, this.tuning, dt)
  }

  /**
   * Stands down (touching the ground) or cranked up (out of the way). Switched through their
   * collision groups: a disabled collider keeps its ground contacts in this Rapier version.
   */
  private setStands(down: boolean): void {
    for (const c of this.stands) c.setCollisionGroups(down ? TRAILER_COLLIDER_GROUPS : 0)
  }

  /** Back to a parked pose, uncoupled. */
  resetPose(position: Vec3, yaw: number): void {
    this.uncouple()
    this.sim.resetPose(position, yaw)
  }

  dispose(): void {
    this.unstrap()
    if (this.joint && this.world.getImpulseJoint(this.joint.handle)) this.world.removeImpulseJoint(this.joint, false)
    this.joint = null
    this.tractor = null
    this.sim.dispose()
  }
}
