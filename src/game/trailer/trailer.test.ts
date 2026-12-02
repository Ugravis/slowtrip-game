import RAPIER, { type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { LEVELING, VEHICLES, VEHICLE_IDS, type DriveInput, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { attitudeOf, toWorld, yawQuat } from '@/game/vehicle/attitude'
import { DT, createBumpyWorld, createFlatWorld, createIndependent, createSolid } from '@/game/vehicle/testBench'
import { alignToHitch, canCouple, canUncouple, nearestCoupler, trailerBrake, trailerPedal } from './coupling'
import { FIFTH_WHEEL_STEP, accepts, couplingGap, hitchPoint, isFifthWheel, type CouplerKind, type HitchKind } from './hitch'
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
    ]
    const all: CouplerKind[] = ['ball', 'hook', 'fifthLow', 'fifthHigh']
    for (const [hitch, ok] of table) for (const c of all) expect(accepts(hitch, c)).toBe(ok.includes(c))
  })

  it('fits the fleet as planned', () => {
    const kinds = Object.fromEntries(VEHICLE_IDS.map((id) => [id, VEHICLES[id].spec.hitch?.kind ?? null]))
    expect(kinds).toEqual({
      gt3: null,
      sedan: 'ball',
      independent: 'ball',
      solidAxle: 'combined',
      van: 'ball',
      van4x4: 'combined',
      truck: 'hook',
      tractor: 'fifthLow',
      heavyTractor: 'fifthCombined',
      military: 'hook',
    })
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

  it('carry goods, except the tanker', () => {
    expect(TRAILER_IDS.filter((id) => !TRAILERS[id].spec.cargo)).toEqual(['highSemi'])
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

const create = (world: World, id: VehicleId): VehicleSim =>
  VEHICLES[id].spec.kind === 'independent' ? createIndependent(world, 1.6, undefined, id) : createSolid(world, 1.8, undefined, id)

const COUPLER: Record<TrailerId, CouplerKind> = { compact: 'ball', utility: 'hook', lowSemi: 'fifthLow', highSemi: 'fifthHigh' }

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
): { v: VehicleSim; t: Trailer<string>; hitch: { x: number; y: number; z: number } } => {
  const v = create(world, vehicle)
  const tuning = VEHICLES[vehicle].tuning
  const hitch = hitchPoint(VEHICLES[vehicle].spec.hitch!, COUPLER[trailer], { x: 0, y: 0, z: 0 })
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
  const hitchSpec = VEHICLES[vehicle].spec.hitch!
  v.setPayload(0, ZERO, LEVELING, {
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
    ['tractor', 'lowSemi'],
    ['heavyTractor', 'lowSemi'],
    ['heavyTractor', 'highSemi'],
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
    ['tractor', 'lowSemi'],
    ['heavyTractor', 'lowSemi'],
    ['heavyTractor', 'highSemi'],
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

  it.each([['tractor'], ['heavyTractor']] as [VehicleId][])('%s keeps a loaded semitrailer upright at full lock, up to 90 km/h', (vehicle) => {
    for (const kmh of [50, 90]) {
      const world = createFlatWorld()
      const { v, t } = coupled(world, vehicle, 'lowSemi', 24000)
      for (const b of [...v.bodies, t.chassis]) b.setLinvel({ x: 0, y: 0, z: -kmh / 3.6 }, true)
      // Steady full lock, then a slalom: steering untouched, the roll assist keeps it on its wheels.
      expect(drive(world, v, t, vehicle, 4, 0.4, 1)).toBeLessThan(0.15)
      let roll = 0
      for (let i = 0; i < 4; i++) roll = Math.max(roll, drive(world, v, t, vehicle, 1.5, 0.5, i % 2 ? 1 : -1))
      expect(roll, `${kmh} km/h`).toBeLessThan(0.15)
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
