import RAPIER, { type RigidBody, type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { LEVELING, VEHICLES, VEHICLE_IDS, type DriveInput, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { bodyBounds } from '@/game/vehicle/vehicleConfig'
import { attitudeOf, headingOf, toWorld, yawQuat } from '@/game/vehicle/attitude'
import { DT, createBumpyWorld, createFlatWorld, createIndependent, createSolid } from '@/game/vehicle/testBench'
import { alignToHitch, canCouple, canUncouple, nearestCoupler, trailerBrake, trailerPedal } from './coupling'
import { FIFTH_WHEEL_STEP, accepts, bedLoadable, couplingGap, hitchFor, hitchPoint, isFifthWheel, usableHitches, type CouplerKind, type HitchKind } from './hitch'
import type { Trailer } from './trailer'
import { createTrailer } from './trailerBench'
import { TRAILERS, TRAILER_IDS, couplerLoad, wheelShare, type TrailerId } from './trailerConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const HOLD: DriveInput = { throttle: 0, steer: 0, handbrake: true }
const ZERO = { x: 0, y: 0, z: 0 }

describe('hitches', () => {
  it('takes the couplers of its kind only, combined ones both', () => {
    const table: [HitchKind, CouplerKind[]][] = [
      ['ball', ['ball']],
      ['hook', ['hook']],
      ['combined', ['ball', 'hook']],
      ['fifthLow', ['fifthLow']],
      ['fifthHigh', ['fifthHigh']],
      ['fifthCombined', ['fifthLow', 'fifthHigh']],
      ['gooseneck', ['gooseneck']],
    ]
    const all: CouplerKind[] = ['ball', 'hook', 'fifthLow', 'fifthHigh', 'gooseneck']
    for (const [hitch, ok] of table) for (const c of all) expect(accepts(hitch, c)).toBe(ok.includes(c))
  })

  it('fits the fleet as planned', () => {
    const kinds = Object.fromEntries(VEHICLE_IDS.map((id) => [id, VEHICLES[id].spec.hitch?.kind ?? null]))
    expect(kinds).toEqual({
      gt3: null,
      sedan: 'ball',
      carrier: 'hook',
      bogieCarrier: 'hook',
      fastTracked: 'hook',
      fastBogie: 'hook',
      excavator: null,
      crawler: 'hook',
      loader: 'hook',
      independent: 'ball',
      solidAxle: 'combined',
      van: 'ball',
      van4x4: 'combined',
      truck: 'hook',
      tractor: 'fifthLow',
      heavyTractor: 'fifthCombined',
      rigidTruck: 'hook',
      military: 'hook',
      pickup: 'combined',
    })
    expect(VEHICLE_IDS.filter((id) => VEHICLES[id].spec.gooseneck)).toEqual(['solidAxle', 'pickup'])
  })

  it('takes a gooseneck in the bed, the rear hitch kept', () => {
    const pickup = VEHICLES.solidAxle.spec
    expect(hitchFor(pickup, 'gooseneck')).toBe(pickup.gooseneck)
    expect(hitchFor(pickup, 'ball')).toBe(pickup.hitch)
    expect(hitchFor(pickup, 'hook')).toBe(pickup.hitch)
    expect(hitchFor(pickup, 'fifthLow')).toBeUndefined()
    expect(pickup.cargo).toBeDefined()
  })

  it('shares the bed: goods rule the gooseneck out, a gooseneck trailer rules loading out', () => {
    const pickup = VEHICLES.solidAxle.spec
    expect(hitchFor(usableHitches(pickup, true), 'gooseneck')).toBeUndefined()
    expect(hitchFor(usableHitches(pickup, true), 'ball')).toBe(pickup.hitch)
    expect(hitchFor(usableHitches(pickup, false), 'gooseneck')).toBe(pickup.gooseneck)
    expect(bedLoadable('gooseneck')).toBe(false)
    expect(bedLoadable('ball')).toBe(true)
    expect(bedLoadable(undefined)).toBe(true)
  })

  it('lowers an adjustable fifth wheel for a low kingpin', () => {
    const hitch = VEHICLES.heavyTractor.spec.hitch!
    const out = { x: 0, y: 0, z: 0 }
    expect(hitchPoint(hitch, 'fifthHigh', out).y).toBe(hitch.mount.y)
    expect(hitchPoint(hitch, 'fifthLow', out).y).toBeCloseTo(hitch.mount.y - FIFTH_WHEEL_STEP)
  })

  it('reaches higher or lower with an adjustable drawbar', () => {
    const at = { x: 0, y: 0.9, z: 0 }
    expect(couplingGap(at, { x: 0, y: 0.46, z: 0 }, 'hook')).toBe(Infinity)
    expect(couplingGap(at, { x: 0, y: 0.46, z: 0 }, 'hook', 0.45)).toBe(0)
  })

  it('reaches a coupler close across the ground and in height only', () => {
    const at = { x: 0, y: 0.5, z: 0 }
    expect(couplingGap(at, { x: 0.3, y: 0.6, z: 0.3 }, 'ball')).toBeCloseTo(Math.hypot(0.3, 0.3))
    expect(couplingGap(at, { x: 1, y: 0.5, z: 0 }, 'ball')).toBe(Infinity)
    expect(couplingGap(at, { x: 0, y: 0.8, z: 0 }, 'ball')).toBeLessThan(Infinity)
    expect(couplingGap(at, { x: 0, y: 0.8, z: 0 }, 'fifthLow')).toBe(Infinity)
  })

  it('offers the nearest free trailer the hitch takes', () => {
    const point = (z: number) => ({ x: 0, y: 0, z })
    const pick = nearestCoupler(
      [
        { id: 'far', kind: 'ball', point: point(0.5), free: true },
        { id: 'near', kind: 'ball', point: point(0.2), free: true },
        { id: 'taken', kind: 'ball', point: point(0.1), free: false },
        { id: 'wrong', kind: 'hook', point: point(0), free: true },
      ],
      (k) => accepts('ball', k),
      () => point(0),
    )
    expect(pick).toBe('near')
  })
})

describe('brakes', () => {
  it('brake with the pedal against the motion, and only then', () => {
    expect(trailerBrake(-0.8, 10)).toBeCloseTo(0.8)
    expect(trailerBrake(0.8, -10)).toBeCloseTo(0.8)
    expect(trailerBrake(1, 10)).toBe(0)
    expect(trailerBrake(-1, 0.2)).toBe(0)
    expect(trailerPedal(0.5, 4)).toBeCloseTo(-0.5)
    expect(trailerPedal(0.5, -4)).toBeCloseTo(0.5)
    expect(trailerPedal(0, 4)).toBe(0)
  })

  it('let the trailer go only once stopped', () => {
    expect(canUncouple(0.1)).toBe(true)
    expect(canUncouple(-2)).toBe(false)
    expect(canCouple(-1)).toBe(true)
    expect(canCouple(-3)).toBe(false)
  })
})

describe('trailer specs', () => {
  it('rest part of their weight on the coupler, its springs rated for the rest', () => {
    for (const id of TRAILER_IDS) {
      const { spec } = TRAILERS[id]
      const share = wheelShare(spec)
      expect(share).toBeGreaterThan(0.5)
      expect(share).toBeLessThan(1)
      expect(spec.springScales).toEqual(spec.axles.map(() => share))
    }
  })

  it('carry goods, except the tanker and the vehicle carriers', () => {
    expect(TRAILER_IDS.filter((id) => !TRAILERS[id].spec.cargo)).toEqual(['highSemi', 'carTrailer', 'lowboy', 'flatbed'])
    expect(TRAILER_IDS.filter((id) => TRAILERS[id].spec.carrier)).toEqual(['carTrailer', 'lowboy', 'flatbed'])
  })

  it('brings the coupler onto the hitch, wheels left at the axle line', () => {
    const pose = { position: { x: 1, y: 0.5, z: 4 }, rotation: yawQuat(0.3) }
    const coupler = { x: 0, y: 0.1, z: -2 }
    const pivot = { x: 0, y: -0.2, z: 0.2 }
    const target = { x: 1.2, y: 0.75, z: 1.7 }
    const out = alignToHitch(pose, coupler, pivot, target)
    const c = toWorld(out.position, out.rotation, coupler)
    expect(c.x).toBeCloseTo(target.x, 5)
    expect(c.y).toBeCloseTo(target.y, 5)
    expect(c.z).toBeCloseTo(target.z, 5)
    // Nose up, heading kept.
    expect(attitudeOf(out.rotation).pitch).toBeGreaterThan(attitudeOf(pose.rotation).pitch)
    expect(Math.abs(attitudeOf(out.rotation).roll)).toBeLessThan(1e-6)
  })
})

/** Flat ground a few kilometers across, tilted nose-down toward -Z by `slope` (rad): room for highway runs. */
const bigWorld = (slope: number): World => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = DT
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation({ x: Math.sin(slope / 2), y: 0, z: 0, w: Math.cos(slope / 2) }))
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 0.5, 3000).setTranslation(0, -0.5, 0), ground)
  return world
}

/** Flat ground with a ramp rising toward -Z from `from` m north of the origin, at `slope` (rad). */
const rampWorld = (slope: number, from: number): World => {
  const world = bigWorld(0)
  const length = 3000
  const ramp = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setRotation({ x: Math.sin(slope / 2), y: 0, z: 0, w: Math.cos(slope / 2) })
      .setTranslation(0, -0.5 * Math.cos(slope) + length * Math.sin(slope), -from - 0.5 * Math.sin(slope) - length * Math.cos(slope)),
  )
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 0.5, length), ramp)
  return world
}

const create = (world: World, id: VehicleId): VehicleSim =>
  VEHICLES[id].spec.kind === 'independent' ? createIndependent(world, 1.6, undefined, id) : createSolid(world, 1.8, undefined, id)

const COUPLER: Record<TrailerId, CouplerKind> = {
  compact: 'ball',
  utility: 'hook',
  drawbar: 'hook',
  lowSemi: 'fifthLow',
  highSemi: 'fifthHigh',
  carTrailer: 'ball',
  lowboy: 'fifthHigh',
  flatbed: 'fifthHigh',
  caravan: 'gooseneck',
}

/**
 * A vehicle on its wheels and a trailer parked just behind, its coupler in reach; returns both,
 * coupled, the trailer loaded with `payload` kg and its static load on the vehicle's springs (as the
 * scene does).
 */
const coupled = (
  world: World,
  vehicle: VehicleId,
  trailer: TrailerId,
  payload = 0,
  /** Goods in the towing vehicle's own bay, in kg. */
  ownPayload = 0,
): { v: VehicleSim; t: Trailer<string>; hitch: { x: number; y: number; z: number } } => {
  const v = create(world, vehicle)
  const tuning = VEHICLES[vehicle].tuning
  const hitch = hitchPoint(hitchFor(VEHICLES[vehicle].spec, COUPLER[trailer])!, COUPLER[trailer], { x: 0, y: 0, z: 0 })
  // Out of the vehicle's way while it settles.
  const t = createTrailer(world, trailer, 0, 3, 40)
  const step = (): void => {
    v.step(HOLD, tuning, DT)
    t.step(0, true, DT)
    world.step()
    v.afterStep()
    t.sim.afterStep()
  }
  for (let i = 0; i < 120; i++) step()
  const h = toWorld(v.chassis.translation(), v.chassis.rotation(), hitch)
  const c = t.spec.coupler.mount
  t.sim.resetPose({ x: 0.2, y: h.y - c.y + 0.4, z: h.z - c.z + 0.3 }, 0)
  for (let i = 0; i < 180; i++) step()
  const gap = couplingGap(toWorld(v.chassis.translation(), v.chassis.rotation(), hitch), t.couplerPoint(), COUPLER[trailer], t.spec.coupler.drawbarRange)
  expect(gap).toBeLessThan(Infinity)
  t.couple({ id: vehicle, chassis: v.chassis, hitch })
  const bay = t.spec.cargo?.center ?? t.spec.centerOfMass
  t.setPayload(payload, bay)
  const hitchSpec = hitchFor(VEHICLES[vehicle].spec, COUPLER[trailer])!
  v.setPayload(ownPayload, ownPayload ? VEHICLES[vehicle].spec.cargo!.center : ZERO, LEVELING, {
    load: couplerLoad(t.spec, payload, bay),
    point: hitch,
    towed: t.spec.mass + payload,
    leveling: isFifthWheel(hitchSpec.kind) ? 1 : 0,
  })
  return { v, t, hitch }
}

const drive = (world: World, v: VehicleSim, t: Trailer<string>, id: VehicleId, seconds: number, throttle: number, steer: number): number => {
  let maxRoll = 0
  for (let i = 0; i < seconds / DT; i++) {
    t.preload(DT)
    v.step({ throttle, steer, handbrake: false }, VEHICLES[id].tuning, DT)
    t.step(trailerBrake(throttle, v.forwardSpeed()), false, DT)
    world.step()
    v.afterStep()
    t.sim.afterStep()
    maxRoll = Math.max(maxRoll, Math.abs(attitudeOf(t.chassis.rotation()).roll), Math.abs(attitudeOf(v.chassis.rotation()).roll))
  }
  return maxRoll
}

const separation = (v: VehicleSim, t: Trailer<string>, hitch: { x: number; y: number; z: number }): number => {
  const h = toWorld(v.chassis.translation(), v.chassis.rotation(), hitch)
  const c = t.couplerPoint()
  return Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z)
}

describe('towing', () => {
  const pairs: [VehicleId, TrailerId][] = [
    ['sedan', 'compact'],
    ['van4x4', 'utility'],
    ['truck', 'utility'],
    ['rigidTruck', 'drawbar'],
    ['rigidTruck', 'utility'],
    ['tractor', 'lowSemi'],
    ['heavyTractor', 'lowSemi'],
    ['heavyTractor', 'highSemi'],
    ['sedan', 'carTrailer'],
    ['heavyTractor', 'lowboy'],
    ['heavyTractor', 'flatbed'],
    ['solidAxle', 'caravan'],
  ]

  it.each(pairs)('%s pulls the %s: straight, through a turn, braking, backing up', (vehicle, trailer) => {
    const world = createFlatWorld()
    const { v, t, hitch } = coupled(world, vehicle, trailer)
    drive(world, v, t, vehicle, 8, 0.8, 0)
    // The full tanker makes the slowest train: about 40 t.
    expect(v.forwardSpeed()).toBeGreaterThan(5)
    expect(t.sim.forwardSpeed()).toBeCloseTo(v.forwardSpeed(), 0)
    expect(drive(world, v, t, vehicle, 6, 0.5, 0.6)).toBeLessThan(0.25)
    // Full brake pedal until stopped: the trailer's brakes help, nothing jackknifes.
    let braking = 0
    while (v.forwardSpeed() > 0.5 && braking < 6) {
      drive(world, v, t, vehicle, 0.25, -1, 0)
      braking += 0.25
    }
    expect(braking).toBeLessThan(6)
    drive(world, v, t, vehicle, 2, 0, 0)
    drive(world, v, t, vehicle, 3, -0.3, 0)
    expect(separation(v, t, hitch)).toBeLessThan(0.02)
    expect(Math.abs(attitudeOf(t.chassis.rotation()).roll)).toBeLessThan(0.1)
  })

  it('puts part of a semitrailer on the drive axle', () => {
    const world = createFlatWorld()
    const v = create(world, 'tractor')
    for (let i = 0; i < 180; i++) {
      v.step(HOLD, VEHICLES.tractor.tuning, DT)
      world.step()
      v.afterStep()
    }
    const alone = v.wheelStates[2]!.load + v.wheelStates[3]!.load
    const world2 = createFlatWorld()
    const pair = coupled(world2, 'tractor', 'lowSemi')
    drive(world2, pair.v, pair.t, 'tractor', 1, 0, 0)
    const withSemi = pair.v.wheelStates[2]!.load + pair.v.wheelStates[3]!.load
    // About a third of the empty semitrailer's weight.
    expect(withSemi - alone).toBeGreaterThan(0.25 * TRAILERS.lowSemi.spec.mass * 9.81)
  })

  it('stays coupled and upright over bumps', () => {
    const world = createBumpyWorld(0.08)
    const { v, t, hitch } = coupled(world, 'van4x4', 'utility')
    expect(drive(world, v, t, 'van4x4', 10, 0.6, 0)).toBeLessThan(0.2)
    expect(separation(v, t, hitch)).toBeLessThan(0.02)
  })

  it('coasts to a stop with the full tanker, brakes off', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'heavyTractor', 'highSemi')
    drive(world, v, t, 'heavyTractor', 8, 1, 0)
    while (v.forwardSpeed() > 0.3) drive(world, v, t, 'heavyTractor', DT, -1, 0)
    drive(world, v, t, 'heavyTractor', 3, 0, 0)
    expect(Math.abs(v.forwardSpeed())).toBeLessThan(0.02)
  })

  it('keeps every wheel still while the train stands, brakes off', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'tractor', 'lowSemi')
    const standStill = (): void => {
      for (let i = 0; i < 300; i++) {
        t.preload(DT)
        v.step({ throttle: 0, steer: 0, handbrake: false }, VEHICLES.tractor.tuning, DT)
        t.step(0, false, DT, false)
        world.step()
        v.afterStep()
        t.sim.afterStep()
      }
    }
    standStill()
    const before = [...v.wheelStates, ...t.sim.wheelStates].map((w) => w.rotation)
    standStill()
    ;[...v.wheelStates, ...t.sim.wheelStates].forEach((w, i) => expect(w.rotation).toBeCloseTo(before[i]!, 3))
  })

  it.each<[VehicleId, TrailerId, VehicleId]>([
    ['heavyTractor', 'lowboy', 'military'],
    ['heavyTractor', 'flatbed', 'truck'],
    ['independent', 'carTrailer', 'sedan'],
  ])('%s pulls the %s, a %s strapped on: straight, through a turn, braking', (vehicle, trailer, load) => {
    const world = createFlatWorld()
    const { v, t, hitch } = coupled(world, vehicle, trailer)
    // Set down on the deck's middle, settled on its wheels, strapped.
    // The main deck: the last one listed.
    const deck = t.spec.body[t.spec.carrier!.deck.at(-1)!]!
    const l = create(world, load)
    const at = toWorld(t.chassis.translation(), t.chassis.rotation(), { x: 0, y: deck.center.y + deck.halfExtents.y + 1.6, z: deck.center.z })
    l.resetPose(at, 0)
    for (let i = 0; i < 120; i++) {
      t.preload(DT)
      v.step(HOLD, VEHICLES[vehicle].tuning, DT)
      l.step(HOLD, VEHICLES[load].tuning, DT)
      t.step(0, true, DT)
      world.step()
      v.afterStep()
      l.afterStep()
      t.sim.afterStep()
    }
    t.strap(load, l.bodies, l.spec.mass)
    const hitchSpec = VEHICLES[vehicle].spec.hitch!
    v.setPayload(0, ZERO, LEVELING, { load: t.staticLoad, point: hitch, towed: t.spec.mass + t.payloadMass, leveling: isFifthWheel(hitchSpec.kind) ? 1 : 0 })
    const carriedDrive = (seconds: number, throttle: number, steer: number): number => {
      let roll = 0
      for (let i = 0; i < seconds / DT; i++) {
        roll = Math.max(roll, drive(world, v, t, vehicle, DT, throttle, steer))
        t.carry()
      }
      return roll
    }
    carriedDrive(8, 0.8, 0)
    expect(v.forwardSpeed()).toBeGreaterThan(5)
    expect(carriedDrive(6, 0.5, 0.6)).toBeLessThan(0.25)
    let braking = 0
    while (v.forwardSpeed() > 0.5 && braking < 8) {
      carriedDrive(0.25, -1, 0)
      braking += 0.25
    }
    expect(braking).toBeLessThan(8)
    expect(separation(v, t, hitch)).toBeLessThan(0.02)
    // Still where it was strapped, on the deck.
    const local = toWorld(t.chassis.translation(), t.chassis.rotation(), { x: 0, y: 0, z: deck.center.z })
    const p = l.chassis.translation()
    expect(Math.hypot(p.x - local.x, p.z - local.z)).toBeLessThan(0.3)
  })

  it('parks on its stands once uncoupled', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'tractor', 'lowSemi')
    drive(world, v, t, 'tractor', 2, 0, 0)
    t.uncouple()
    expect(t.tractor).toBeNull()
    drive(world, v, t, 'tractor', 3, 0.5, 0)
    // The tractor drove away, the semitrailer stays level on its legs.
    expect(Math.abs(attitudeOf(t.chassis.rotation()).pitch)).toBeLessThan(0.05)
    expect(t.couplerPoint().y).toBeGreaterThan(0.9)
    expect(Math.abs(t.sim.forwardSpeed())).toBeLessThan(0.1)
  })

  const DEG = 180 / Math.PI
  const built: [VehicleId, TrailerId][] = [
    ['sedan', 'compact'],
    ['independent', 'compact'],
    ['solidAxle', 'compact'],
    ['van', 'compact'],
    ['van4x4', 'compact'],
    ['solidAxle', 'utility'],
    ['van4x4', 'utility'],
    // Higher pintle hooks: the adjustable drawbar is set up to them.
    ['truck', 'utility'],
    ['military', 'utility'],
    ['rigidTruck', 'drawbar'],
    ['rigidTruck', 'utility'],
    ['truck', 'drawbar'],
    ['military', 'drawbar'],
    ['tractor', 'lowSemi'],
    ['heavyTractor', 'lowSemi'],
    ['heavyTractor', 'highSemi'],
    ['solidAxle', 'caravan'],
  ]
  it.each(built)('%s tows the %s it is built for level', (vehicle, trailer) => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, vehicle, trailer)
    drive(world, v, t, vehicle, 3, 0, 0)
    expect(Math.abs(attitudeOf(t.chassis.rotation()).pitch) * DEG).toBeLessThan(0.6)
  })

  it.each([['tractor'], ['heavyTractor']] as [VehicleId][])('%s pulls a loaded semitrailer and takes a turn', (vehicle) => {
    const world = createFlatWorld()
    const { v, t, hitch } = coupled(world, vehicle, 'lowSemi', 24000)
    drive(world, v, t, vehicle, 12, 1, 0)
    expect(v.forwardSpeed()).toBeGreaterThan(3)
    // Loaded, it leans more than empty, and stays up.
    expect(drive(world, v, t, vehicle, 6, 0.5, 0.5)).toBeLessThan(0.3)
    expect(separation(v, t, hitch)).toBeLessThan(0.02)
  })

  it.each([['tractor'], ['heavyTractor']] as [VehicleId][])('%s leans a loaded semitrailer through a full-lock turn, and stays up', (vehicle) => {
    for (const kmh of [50, 70]) {
      const world = createFlatWorld()
      const { v, t } = coupled(world, vehicle, 'lowSemi', 24000)
      for (const b of [...v.bodies, t.chassis]) b.setLinvel({ x: 0, y: 0, z: -kmh / 3.6 }, true)
      // Steering untouched; the roll assist takes a capped share of the turn's overturning moment.
      expect(drive(world, v, t, vehicle, 6, 0.4, 1), `${kmh} km/h`).toBeLessThan(0.3)
    }
  })

  it.each([['tractor'], ['heavyTractor']] as [VehicleId][])('%s reaches highway speed with a loaded semitrailer, and climbs', (vehicle) => {
    const flat = bigWorld(0)
    const a = coupled(flat, vehicle, 'lowSemi', 24000)
    drive(flat, a.v, a.t, vehicle, 60, 1, 0)
    expect(a.v.forwardSpeed() * 3.6).toBeGreaterThan(80)
    const hill = bigWorld(Math.atan(0.05))
    const b = coupled(hill, vehicle, 'lowSemi', 24000)
    drive(hill, b.v, b.t, vehicle, 60, 1, 0)
    // A 5 % grade: about 40 t on about 330 to 370 kW.
    expect(b.v.forwardSpeed() * 3.6).toBeGreaterThan(30)
  })

  it.each([['tractor'], ['heavyTractor']] as [VehicleId][])('%s keeps its ride height under a loaded semitrailer', (vehicle) => {
    const alone = createFlatWorld()
    const solo = create(alone, vehicle)
    for (let i = 0; i < 240; i++) {
      solo.step(HOLD, VEHICLES[vehicle].tuning, DT)
      alone.step()
      solo.afterStep()
    }
    const world = createFlatWorld()
    const { v, t } = coupled(world, vehicle, 'lowSemi', 24000)
    drive(world, v, t, vehicle, 3, 0, 0)
    expect(Math.abs(attitudeOf(v.chassis.rotation()).pitch) * DEG).toBeLessThan(1)
    // Tires squash a few centimeters; the air suspension takes back the springs' sag.
    expect(solo.chassis.translation().y - v.chassis.translation().y).toBeLessThan(0.07)
    expect(Math.abs(attitudeOf(t.chassis.rotation()).pitch) * DEG).toBeLessThan(1)
  })
})

describe('pick-up and fifth-wheel caravan', () => {
  it('turns under the caravan up to a right angle, its body clear of the caravan', () => {
    const pickup = VEHICLES.solidAxle.spec
    const caravan = TRAILERS.caravan.spec
    const ball = pickup.gooseneck!.mount
    const pin = caravan.coupler.mount
    let hits = 0
    for (const p of pickup.body) {
      const bottom = p.center.y - p.halfExtents.y - ball.y
      const top = p.center.y + p.halfExtents.y - ball.y
      // The pick-up's volume around its ball, sampled every 5 cm along its outline.
      const outline: { x: number; z: number }[] = []
      for (let u = -1; u <= 1; u += 0.05 / p.halfExtents.x)
        for (const w of [-1, 1]) outline.push({ x: p.center.x + u * p.halfExtents.x - ball.x, z: p.center.z + w * p.halfExtents.z - ball.z })
      for (let u = -1; u <= 1; u += 0.05 / p.halfExtents.z)
        for (const w of [-1, 1]) outline.push({ x: p.center.x + w * p.halfExtents.x - ball.x, z: p.center.z + u * p.halfExtents.z - ball.z })
      for (const c of caravan.body) {
        // Clear in height: the upper deck over the cab's roof.
        if (c.center.y - c.halfExtents.y - pin.y >= top || c.center.y + c.halfExtents.y - pin.y <= bottom) continue
        for (let deg = -90; deg <= 90; deg += 2) {
          const a = deg / (180 / Math.PI)
          for (const o of outline) {
            const x = o.x * Math.cos(a) - o.z * Math.sin(a) + pin.x
            const z = o.x * Math.sin(a) + o.z * Math.cos(a) + pin.z
            if (Math.abs(x - c.center.x) < c.halfExtents.x && Math.abs(z - c.center.z) < c.halfExtents.z) hits++
          }
        }
      }
    }
    expect(hits).toBe(0)
  })

  it('rides its upper deck low over the bed rails, its legs clear of the pick-up', () => {
    const pickup = VEHICLES.solidAxle.spec
    const caravan = TRAILERS.caravan.spec
    const ball = pickup.gooseneck!.mount
    const rails = pickup.body[0]!.center.y + pickup.body[0]!.halfExtents.y - ball.y
    const roof = Math.max(...pickup.body.map((b) => b.center.y + b.halfExtents.y)) - ball.y
    const deck = caravan.body[0]!
    const bottom = deck.center.y - deck.halfExtents.y - caravan.coupler.mount.y
    // Like the photo: over the rails, under the cab's roof.
    expect(bottom - rails).toBeGreaterThan(0.2)
    expect(bottom).toBeLessThan(roof)
    const tail = Math.max(...pickup.body.map((b) => b.center.z + b.halfExtents.z)) - ball.z
    for (const s of caravan.stands) expect(s.center.z - caravan.coupler.mount.z).toBeGreaterThan(tail + 0.3)
  })
})

describe('rigid truck and drawbar trailer', () => {
  const heading = (b: { chassis: RigidBody }): number => headingOf(b.chassis.rotation())
  const truck = VEHICLES.rigidTruck.spec
  const spec = TRAILERS.drawbar.spec
  const train = (): { v: VehicleSim; t: Trailer<string> } => {
    const { v, t } = coupled(createFlatWorld(), 'rigidTruck', 'drawbar')
    return { v, t }
  }

  it('puts the wheels where the photo has them', () => {
    const rear = truck.axles.slice(1).map((a) => a.z)
    // 6x4: one steered axle, a driven tandem about 1.35 m apart far back under the box.
    expect(truck.axles.map((a) => a.steer)).toEqual([1, 0, 0])
    expect(truck.axles.map((a) => a.driven)).toEqual([false, true, true])
    expect(rear[1]! - rear[0]!).toBeCloseTo(1.35, 1)
    const { min, max } = bodyBounds(truck)
    const length = max.z - min.z
    expect(length).toBeGreaterThan(9.5)
    expect(length).toBeLessThan(10.5)
    // Front axle just behind the nose, the tandem's middle a third of the length from the tail.
    expect(truck.axles[0]!.z - min.z).toBeCloseTo(1.05, 1)
    expect((max.z - (rear[0]! + rear[1]!) / 2) / length).toBeGreaterThan(0.3)
    expect((max.z - (rear[0]! + rear[1]!) / 2) / length).toBeLessThan(0.4)
    expect(truck.wheelBase).toBeCloseTo((rear[0]! + rear[1]!) / 2 - truck.axles[0]!.z, 1)
    // The trailer's tandem sits under the middle of its box, a little behind it.
    const box = spec.body[0]!
    const mid = (spec.axles[0]!.z + spec.axles[1]!.z) / 2
    expect(spec.axles[1]!.z - spec.axles[0]!.z).toBeCloseTo(1.35, 1)
    expect(mid).toBeGreaterThan(box.center.z)
    expect(mid).toBeLessThan(box.center.z + 0.15 * 2 * box.halfExtents.z)
    expect(spec.axles.every((a) => !a.driven && a.steer === 0)).toBe(true)
  })

  it('stays within the 18.75 m of a road train, boxes at the same height', () => {
    const t = bodyBounds(truck)
    const d = bodyBounds(spec)
    const hook = truck.hitch!.mount.z
    // Truck's nose to the hook, then the trailer from its eye to its tail.
    const total = hook - t.min.z + (d.max.z - spec.coupler.mount.z)
    expect(total).toBeLessThan(18.75)
    expect(total).toBeGreaterThan(17)
    // Same roof line, within 0.1 m, once settled.
    const { v, t: tr } = train()
    const roof = (s: typeof truck | typeof spec, y: number): number => Math.max(...s.body.map((b) => b.center.y + b.halfExtents.y)) + y
    const gap = Math.abs(roof(truck, v.chassis.translation().y) - roof(spec, tr.chassis.translation().y))
    expect(gap).toBeLessThan(0.1)
  })

  it('hangs its hook under the box, level with the eye', () => {
    const { max } = bodyBounds(truck)
    expect(max.z - truck.hitch!.mount.z).toBeGreaterThan(1)
    expect(accepts(truck.hitch!.kind, spec.coupler.kind)).toBe(true)
    const { v, t } = train()
    const h = toWorld(v.chassis.translation(), v.chassis.rotation(), truck.hitch!.mount)
    expect(Math.abs(t.couplerPoint().y - h.y)).toBeLessThan(0.02)
    expect(h.y).toBeGreaterThan(0.6)
    expect(h.y).toBeLessThan(0.8)
  })

  it('backs up straight and round a bend without folding', () => {
    const world = createFlatWorld()
    const { v, t, hitch } = coupled(world, 'rigidTruck', 'drawbar')
    drive(world, v, t, 'rigidTruck', 6, -0.6, 0)
    expect(v.forwardSpeed()).toBeLessThan(-1)
    expect(Math.abs(heading(t) - heading(v))).toBeLessThan(0.15)
    drive(world, v, t, 'rigidTruck', 2, -0.4, 0.2)
    expect(Math.abs(heading(t) - heading(v))).toBeLessThan(0.8)
    expect(separation(v, t, hitch)).toBeLessThan(0.02)
  })

  it('pulls both loaded, takes full-lock turns upright, and holds highway speed', () => {
    for (const kmh of [30, 50]) {
      const world = createFlatWorld()
      const { v, t, hitch } = coupled(world, 'rigidTruck', 'drawbar', 12000, 11000)
      for (const b of [...v.bodies, t.chassis]) b.setLinvel({ x: 0, y: 0, z: -kmh / 3.6 }, true)
      expect(drive(world, v, t, 'rigidTruck', 6, 0.4, 1), `${kmh} km/h`).toBeLessThan(0.3)
      expect(separation(v, t, hitch)).toBeLessThan(0.02)
    }
    const flat = bigWorld(0)
    const a = coupled(flat, 'rigidTruck', 'drawbar', 12000, 11000)
    drive(flat, a.v, a.t, 'rigidTruck', 60, 1, 0)
    expect(a.v.forwardSpeed() * 3.6).toBeGreaterThan(70)
    // Up to speed on the flat, then a 5 % grade a few hundred meters on.
    const hill = rampWorld(Math.atan(0.05), 300)
    const b = coupled(hill, 'rigidTruck', 'drawbar', 12000, 11000)
    drive(hill, b.v, b.t, 'rigidTruck', 60, 1, 0)
    // A 5 % grade, about 40 t: well onto the ramp by then.
    expect(b.v.chassis.translation().z).toBeLessThan(-350)
    expect(b.v.forwardSpeed() * 3.6).toBeGreaterThan(25)
  })

  it('keeps its ride height and level under a full load', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'rigidTruck', 'drawbar', 12000, 11000)
    drive(world, v, t, 'rigidTruck', 3, 0, 0)
    for (const b of [v.chassis, t.chassis]) expect(Math.abs(attitudeOf(b.rotation()).pitch) * (180 / Math.PI)).toBeLessThan(1.2)
    expect(Math.abs(attitudeOf(v.chassis.rotation()).roll) * (180 / Math.PI)).toBeLessThan(0.5)
  })

  it('parks level on its jockey wheel once uncoupled', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'rigidTruck', 'drawbar', 6000)
    drive(world, v, t, 'rigidTruck', 2, 0, 0)
    t.uncouple()
    drive(world, v, t, 'rigidTruck', 3, 0.5, 0)
    expect(Math.abs(attitudeOf(t.chassis.rotation()).pitch) * (180 / Math.PI)).toBeLessThan(1)
    expect(Math.abs(t.sim.forwardSpeed())).toBeLessThan(0.1)
  })
})

describe('carried loads', () => {
  it('keeps the lowboy on all its wheels under a trailer standing over its axles', () => {
    const world = createFlatWorld()
    const { v, t } = coupled(world, 'heavyTractor', 'lowboy')
    // A car transporter on the main deck, right over the axles: its frame just above the deck,
    // where the lowboy's wheel sweeps start.
    const deck = t.spec.body[t.spec.carrier!.deck.at(-1)!]!
    const axles = t.spec.axles.reduce((s, a) => s + a.z, 0) / t.spec.axles.length
    const { spec, tuning } = TRAILERS.carTrailer
    const at = toWorld(t.chassis.translation(), t.chassis.rotation(), {
      x: 0,
      y: deck.center.y + deck.halfExtents.y + tuning.restLength - spec.mountHeight + spec.wheelRadius + 0.05,
      z: axles,
    })
    const load = createTrailer(world, 'carTrailer', at.x, at.y, at.z)
    for (let i = 0; i < 3 / DT; i++) {
      t.preload(DT)
      v.step(HOLD, VEHICLES.heavyTractor.tuning, DT)
      t.step(0, true, DT)
      load.step(0, true, DT)
      world.step()
      v.afterStep()
      t.sim.afterStep()
      load.sim.afterStep()
    }
    expect(t.sim.wheelStates.every((w) => w.inContact)).toBe(true)
    expect(Math.abs(attitudeOf(t.chassis.rotation()).roll)).toBeLessThan(0.01)
  })
})
