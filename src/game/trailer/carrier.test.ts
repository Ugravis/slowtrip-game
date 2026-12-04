import RAPIER, { RigidBodyType, type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { rotateByQuat, type Vec3 } from '@/game/core/math'
import { VEHICLES, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { toWorld } from '@/game/vehicle/attitude'
import { DT, createFlatWorld, createIndependent, createSolid } from '@/game/vehicle/testBench'
import { Winch, placeTowAnchor, stepVehicleWinch, towAnchor } from '@/game/winch'
import { hitchPoint } from './hitch'
import { onDeck } from './carrier'
import { createGroundProbe } from './groundProbe'
import { MIN_RAMP_ANGLE, RAMP_TIME, Ramps, fitRampAngle, rampPose, type GroundProbe, type RampPose } from './ramps'
import type { Trailer } from './trailer'
import { createTrailer } from './trailerBench'
import { TRAILERS, type TrailerId } from './trailerConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const BACK = { x: 0, y: 0, z: 1 }
const UP = { x: 0, y: 1, z: 0 }
const flat =
  (height: number): GroundProbe =>
  (_x, y, _z, max) =>
    y - height <= max ? height : null

describe('ramp fitting', () => {
  it('rests the tip on flat ground', () => {
    const angle = fitRampAngle({ x: 0, y: 1, z: 0 }, BACK, UP, 2.6, 0.7, 0.2, flat(0))
    expect(angle).toBeCloseTo(Math.asin(1 / 2.6), 3)
  })

  it('reaches the ground on a slope', () => {
    // Ground rising toward +Z (behind the trailer), 10 %.
    const slope: GroundProbe = (_x, _y, z) => 0.1 * z
    const angle = fitRampAngle({ x: 0, y: 1, z: 0 }, BACK, UP, 2.6, 0.7, 0.4, slope)
    const tipY = 1 - 2.6 * Math.sin(angle)
    const tipZ = 2.6 * Math.cos(angle)
    expect(tipY).toBeCloseTo(0.1 * tipZ, 2)
  })

  it('follows a tilted trailer', () => {
    // Trailer pitched tail-down by 0.1 rad: its rear axis points down a little.
    const back = { x: 0, y: -Math.sin(0.1), z: Math.cos(0.1) }
    const up = { x: 0, y: Math.cos(0.1), z: Math.sin(0.1) }
    const angle = fitRampAngle({ x: 0, y: 1, z: 0 }, back, up, 2.6, 0.7, 0.2, flat(0))
    // Steeper to the world by the trailer's pitch: still on the ground.
    expect(angle + 0.1).toBeCloseTo(Math.asin(1 / 2.6), 2)
  })

  it('hangs at its steepest over a drop, and lifts no higher than flat-ish over a bump', () => {
    expect(fitRampAngle({ x: 0, y: 1, z: 0 }, BACK, UP, 2.6, 0.7, 0.2, () => null)).toBe(0.7)
    expect(fitRampAngle({ x: 0, y: 1, z: 0 }, BACK, UP, 2.6, 0.7, 0.2, flat(-3))).toBe(0.7)
    expect(fitRampAngle({ x: 0, y: 1, z: 0 }, BACK, UP, 2.6, 0.7, 0.2, flat(3))).toBe(MIN_RAMP_ANGLE)
  })
})

describe('ramp poses', () => {
  const pose: RampPose = { tilt: 0, slide: 0, drop: 0 }

  it('stows flipping ramps upright', () => {
    expect(rampPose('flip', 0, 0.3, pose).tilt).toBeCloseTo(-Math.PI / 2)
    expect(rampPose('flip', 1, 0.3, pose).tilt).toBeCloseTo(0.3)
  })

  it('slides ramps out from under the deck, then tilts them', () => {
    expect(rampPose('slide', 0, 0.3, pose)).toEqual({ tilt: 0, slide: -1, drop: 1 })
    expect(rampPose('slide', 0.5, 0.3, pose)).toEqual({ tilt: 0, slide: 0, drop: 0 })
    expect(rampPose('slide', 1, 0.3, pose).tilt).toBeCloseTo(0.3)
  })
})

describe('ramps', () => {
  const collider = () => {
    const c = { groups: -1, setTranslationWrtParent: () => {}, setRotationWrtParent: () => {}, setCollisionGroups: (g: number) => (c.groups = g) }
    return c
  }

  it('are drivable only once fully down, over RAMP_TIME', () => {
    const colliders = [collider(), collider()]
    const ramps = new Ramps(TRAILERS.lowboy.spec.carrier!.ramps, colliders)
    const at = { x: 0, y: 1, z: 0 }
    const rest = { x: 0, y: 0, z: 0, w: 1 }
    expect(ramps.phase).toBe('up')
    expect(colliders[0]!.groups).toBe(0)
    ramps.lower()
    for (let t = 0; t < RAMP_TIME - 0.1; t += DT) ramps.step(DT, at, rest, flat(0))
    expect(ramps.phase).toBe('lowering')
    expect(colliders[0]!.groups).toBe(0)
    for (let t = 0; t < 0.2; t += DT) ramps.step(DT, at, rest, flat(0))
    expect(ramps.phase).toBe('down')
    expect(colliders[0]!.groups).not.toBe(0)
    ramps.raise()
    expect(colliders[1]!.groups).not.toBe(0)
    ramps.step(DT, at, rest, flat(0))
    expect(ramps.phase).toBe('raising')
    expect(colliders[1]!.groups).toBe(0)
  })

  it('jump over an obstacle at once, and drop back gradually', () => {
    const ramps = new Ramps(TRAILERS.lowboy.spec.carrier!.ramps, [])
    const at = { x: 0, y: 1, z: 0 }
    const rest = { x: 0, y: 0, z: 0, w: 1 }
    ramps.lower()
    for (let t = 0; t < RAMP_TIME + 0.5; t += DT) ramps.step(DT, at, rest, flat(0))
    const onGround = ramps.angle
    ramps.step(DT, at, rest, flat(0.5))
    expect(ramps.angle).toBeLessThan(onGround - 0.15)
    ramps.step(DT, at, rest, flat(0))
    expect(ramps.angle).toBeLessThan(onGround - 0.1)
    for (let t = 0; t < 1; t += DT) ramps.step(DT, at, rest, flat(0))
    expect(ramps.angle).toBeCloseTo(onGround, 3)
  })
})

const create = (world: World, id: VehicleId): VehicleSim =>
  VEHICLES[id].spec.kind === 'independent' ? createIndependent(world, 1.6, undefined, id) : createSolid(world, 1.8, undefined, id)

/** A carrier parked on its stands on flat ground, its ramps down; `vehicle` lined up behind it, facing its tail. */
const parkedWithRamps = (trailer: TrailerId, vehicle: VehicleId) => {
  const world = createFlatWorld()
  const { spec, tuning } = TRAILERS[trailer]
  const t = createTrailer(world, trailer, 0, tuning.restLength - spec.mountHeight + spec.wheelRadius + 0.2, 0)
  const ground = createGroundProbe(world, RAPIER)
  const v = create(world, vehicle)
  const ramps = spec.carrier!.ramps
  v.resetPose({ x: 0, y: 2, z: ramps.hinge.z + ramps.length + 8 }, 0)
  const tuningV = VEHICLES[vehicle].tuning
  const step = (throttle: number, handbrake: boolean): void => {
    v.step({ throttle, steer: 0, handbrake }, tuningV, DT)
    t.step(0, true, DT, false, ground)
    world.step()
    v.afterStep()
    t.sim.afterStep()
    t.carry()
  }
  t.ramps!.lower()
  for (let i = 0; i < (RAMP_TIME + 1) / DT; i++) step(0, true)
  return { world, t, v, step }
}

const poseOf = (body: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } }) => ({
  position: body.translation(),
  rotation: body.rotation(),
})

/** `v`'s chassis position in `t`'s chassis space. */
const inTrailer = (t: Trailer<string>, v: VehicleSim): Vec3 => {
  const q = t.chassis.rotation()
  const p = t.chassis.translation()
  const c = v.chassis.translation()
  return rotateByQuat({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: c.x - p.x, y: c.y - p.y, z: c.z - p.z }, { x: 0, y: 0, z: 0 })
}

/** Drives `v` forward up the ramps until its chassis is over the deck's middle, then stops it. */
const driveOn = (t: Trailer<string>, v: VehicleSim, step: (throttle: number, handbrake: boolean) => void, throttle: number): void => {
  const deck = t.spec.carrier!.deck.map((i) => t.spec.body[i]!)
  const middle = deck.reduce((s, d) => s + d.center.z, 0) / deck.length
  const target = t.chassis.translation().z + middle
  for (let i = 0; i < 40 / DT && v.chassis.translation().z > target; i++) step(throttle, false)
  for (let i = 0; i < 3 / DT; i++) step(0, true)
}

describe('loading', () => {
  const pairs: [TrailerId, VehicleId, number][] = [
    ['carTrailer', 'sedan', 0.4],
    ['lowboy', 'military', 0.6],
    ['flatbed', 'truck', 0.6],
  ]

  it.each(pairs)('the %s rests its ramps on the ground', (trailer) => {
    const { t } = parkedWithRamps(trailer, 'sedan')
    const r = t.spec.carrier!.ramps
    expect(t.ramps!.phase).toBe('down')
    // Tip on the ground: the hinge height over the ramp's length.
    const hingeY = t.chassis.translation().y + r.hinge.y
    expect(t.ramps!.angle).toBeCloseTo(Math.asin(hingeY / r.length), 1)
  })

  it.each(pairs)('the %s takes a %s up its ramps, straps it, carries it, releases it', (trailer, vehicle, throttle) => {
    const { t, v, step } = parkedWithRamps(trailer, vehicle)
    expect(onDeck(t.spec, poseOf(t.chassis), v.spec, poseOf(v.chassis))).toBe(false)
    driveOn(t, v, step, throttle)
    expect(onDeck(t.spec, poseOf(t.chassis), v.spec, poseOf(v.chassis))).toBe(true)
    const mass = v.spec.mass
    const before = t.chassis.translation().y
    t.strap(vehicle, v.bodies, mass, v)
    // A strap per wheel, over its hub, both legs down on the deck (a hub one radius up, less the squash).
    const straps = t.strapped[0]!.straps
    expect(straps).toHaveLength(v.wheelStates.length)
    for (const s of straps)
      for (const drop of s.drop) {
        expect(drop).toBeGreaterThan(0.7 * s.radius)
        expect(drop).toBeLessThan(1.1 * s.radius)
      }
    t.ramps!.raise()
    expect(t.payloadMass).toBe(mass)
    expect(t.overloaded).toBe(mass > t.spec.carrier!.capacity)
    for (const b of v.bodies) expect(b.bodyType()).toBe(RigidBodyType.KinematicPositionBased)
    // Frozen on the deck: the trailer settles under the weight, the vehicle with it.
    const offset = inTrailer(t, v)
    for (let i = 0; i < (RAMP_TIME + 0.5) / DT; i++) step(0, true)
    expect(t.ramps!.phase).toBe('up')
    // Springs rated for the load: it settles, it does not jump.
    expect(Math.abs(t.chassis.translation().y - before)).toBeLessThan(0.05)
    const now = inTrailer(t, v)
    expect(Math.hypot(now.x - offset.x, now.y - offset.y, now.z - offset.z)).toBeLessThan(0.005)
    t.unstrap()
    expect(t.payloadMass).toBe(0)
    for (const b of v.bodies) expect(b.bodyType()).toBe(RigidBodyType.Dynamic)
    for (let i = 0; i < 2 / DT; i++) step(0, true)
    expect(onDeck(t.spec, poseOf(t.chassis), v.spec, poseOf(v.chassis))).toBe(true)
  })
})

describe('carrier extras', () => {
  it('drives up the step ramps onto the gooseneck', () => {
    // Short and steep: a job for a high truck.
    const { t, v, step } = parkedWithRamps('lowboy', 'truck')
    const goose = t.spec.body[0]!
    // Over the deck, then on to the gooseneck's middle.
    const target = t.chassis.translation().z + goose.center.z
    for (let i = 0; i < 40 / DT && v.chassis.translation().z > target; i++) step(0.6, false)
    for (let i = 0; i < 2 / DT; i++) step(0, true)
    const local = inTrailer(t, v)
    expect(local.z).toBeLessThan(-3)
    // Riding on the gooseneck's top, not wedged under it.
    expect(local.y).toBeGreaterThan(goose.center.y + goose.halfExtents.y)
  })

  it('pulls a vehicle up the ramps with its deck winch', () => {
    const { t, v, step } = parkedWithRamps('lowboy', 'truck')
    const winch = new Winch(t.spec.winches![0]!, t.spec.mass)
    const tow = VEHICLES.truck.spec.towPoints.reduce((a, b) => (b.mount.z < a.mount.z ? b : a))
    const anchor = towAnchor('truck', tow)
    placeTowAnchor(anchor, v.chassis)
    stepVehicleWinch(winch, t.chassis, 0, DT, null, null)
    expect(winch.attach(anchor, winch.fairlead, null, VEHICLES.truck.spec.mass)).toBe(true)
    // Wound in, the truck rolling free (no brake, no throttle).
    for (let i = 0; i < 40 / DT && !onDeck(t.spec, poseOf(t.chassis), v.spec, poseOf(v.chassis)); i++) {
      stepVehicleWinch(winch, t.chassis, 1, DT, null, v.chassis)
      step(0, false)
    }
    expect(onDeck(t.spec, poseOf(t.chassis), v.spec, poseOf(v.chassis))).toBe(true)
  })

  it('carries an unstrapped vehicle along on its parking brake, riding with the deck', () => {
    const world = createFlatWorld()
    const tractor = createIndependent(world, 1.6, undefined, 'independent')
    const tuning = VEHICLES.independent.tuning
    const hitch = hitchPoint(VEHICLES.independent.spec.hitch!, 'ball', { x: 0, y: 0, z: 0 })
    const t = createTrailer(world, 'carTrailer', 0, 3, 40)
    const load = createIndependent(world, 1.6, undefined, 'sedan')
    load.resetPose({ x: 30, y: 2, z: 0 }, 0)
    const steps = (n: number, throttle: number, handbrake: boolean): void => {
      for (let i = 0; i < n; i++) {
        tractor.step({ throttle, steer: 0, handbrake }, tuning, DT)
        load.step({ throttle: 0, steer: 0, handbrake: true }, VEHICLES.sedan.tuning, DT)
        t.step(0, handbrake, DT, throttle !== 0)
        world.step()
        tractor.afterStep()
        load.afterStep()
        t.sim.afterStep()
      }
    }
    steps(60, 0, true)
    const h = toWorld(tractor.chassis.translation(), tractor.chassis.rotation(), hitch)
    const c = t.spec.coupler.mount
    t.sim.resetPose({ x: 0, y: h.y - c.y + 0.3, z: h.z - c.z + 0.2 }, 0)
    steps(120, 0, true)
    t.couple({ id: 'independent', chassis: tractor.chassis, hitch })
    // On the rails, over the axle.
    load.resetPose(toWorld(t.chassis.translation(), t.chassis.rotation(), { x: 0, y: 1, z: 0.2 }), 0)
    steps(120, 0, true)
    const before = inTrailer(t, load)
    steps(Math.round(5 / DT), 0.5, false)
    expect(tractor.forwardSpeed()).toBeGreaterThan(3)
    expect(load.onMovingGround).toBe(true)
    const after = inTrailer(t, load)
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.3)
  })
})

describe('trailer on a carrier', () => {
  it('straps a trailer standing on the deck, carries it frozen, releases it', () => {
    const { world, t, step } = parkedWithRamps('flatbed', 'sedan')
    const deck = t.spec.carrier!.deck.map((i) => t.spec.body[i]!)
    const top = deck.reduce((m, d) => Math.max(m, d.center.y + d.halfExtents.y), -Infinity)
    const middle = deck.reduce((s, d) => s + d.center.z, 0) / deck.length
    const { spec, tuning } = TRAILERS.compact
    const p = t.chassis.translation()
    const other = createTrailer(world, 'compact', p.x, p.y + top + tuning.restLength - spec.mountHeight + spec.wheelRadius + 0.1, p.z + middle)
    const both = (): void => {
      other.step(0, true, DT, false)
      step(0, true)
      other.sim.afterStep()
    }
    for (let i = 0; i < 2 / DT; i++) both()
    // Its wheels on the carrier's deck: what makes it strappable.
    expect(other.sim.wheelGround.every((g) => g === t.chassis)).toBe(true)
    t.strap('compact', other.sim.bodies, other.spec.mass, other.sim)
    expect(t.strapped[0]!.straps).toHaveLength(other.sim.wheelStates.length)
    expect(t.payloadMass).toBe(other.spec.mass)
    expect(other.chassis.bodyType()).toBe(RigidBodyType.KinematicPositionBased)
    const offset = inTrailer(t, other.sim)
    t.ramps!.raise()
    for (let i = 0; i < 2 / DT; i++) step(0, true)
    const now = inTrailer(t, other.sim)
    expect(Math.hypot(now.x - offset.x, now.y - offset.y, now.z - offset.z)).toBeLessThan(0.005)
    t.unstrap('compact')
    expect(t.payloadMass).toBe(0)
    expect(other.chassis.bodyType()).toBe(RigidBodyType.Dynamic)
  })
})
