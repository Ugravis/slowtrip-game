import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICLES, VEHICLE_IDS, bodyBounds, headingOf, totalMass, type DriveInput, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { DT, IDLE, createFlatWorld, createIndependent, createMilitary, createSolid, createTracked, createTruck } from '@/game/vehicle/testBench'
import { towAnchor } from './anchors'
import { createTowDriver, driveTowed, type TowPull } from './towDriver'
import { placeTowAnchor, stepVehicleWinch } from './vehicleWinch'
import { Winch } from './winch'

beforeAll(async () => {
  await RAPIER.init()
})

type Id = VehicleId
const create = (world: RAPIER.World, id: Id): VehicleSim =>
  id === 'military'
    ? createMilitary(world)
    : id === 'truck'
      ? createTruck(world)
      : VEHICLES[id].spec.kind === 'solidAxle'
        ? createSolid(world, 1.4, undefined, id)
        : VEHICLES[id].spec.kind === 'tracked'
          ? createTracked(world, 1.1, undefined, id)
          : createIndependent(world, 1.2, undefined, id)

/**
 * `puller` faces north (-Z) at the origin, its front winch hooked to `towed`'s `label` tow point,
 * `gap` meters ahead of its bumper; `towed` faces north too, or south when hooked by its front. Steps both for `seconds` with the given
 * inputs and drum drive; returns how far each chassis moved along Z (+ = south, toward the puller's back).
 */
const tow = (
  pullerId: Id,
  towedId: Id,
  label: 'front' | 'rear',
  gap: number,
  seconds: number,
  drive: number,
  inputs: { puller: DriveInput; towed: DriveInput },
) => {
  const world = createFlatWorld()
  const puller = create(world, pullerId)
  const towed = create(world, towedId)
  const pSpec = VEHICLES[pullerId].spec
  const tSpec = VEHICLES[towedId].spec
  const point = tSpec.towPoints.find((t) => t.label === label)!
  puller.resetPose({ x: 0, y: 1.4, z: 0 }, 0)
  const facing = label === 'front' ? -1 : 1
  towed.resetPose(
    { x: 0, y: towedId === 'military' ? 1.7 : 1.4, z: pSpec.winches![0]!.mount.z - gap - facing * point.mount.z },
    label === 'front' ? Math.PI : 0,
  )
  const winch = new Winch(pSpec.winches![0]!, totalMass(pSpec))
  const anchor = towAnchor(towedId, point)
  const both = (n: number, onStep?: () => void) => {
    for (let i = 0; i < n; i++) {
      puller.step(inputs.puller, VEHICLES[pullerId].tuning, DT)
      towed.step(inputs.towed, VEHICLES[towedId].tuning, DT)
      onStep?.()
      world.step()
      puller.afterStep()
      towed.afterStep()
    }
  }
  both(60)
  const p0 = puller.chassis.translation().z
  const t0 = towed.chassis.translation().z
  stepVehicleWinch(winch, puller.chassis, 0, DT)
  placeTowAnchor(anchor, towed.chassis)
  expect(winch.attach(anchor, winch.fairlead, null, totalMass(tSpec)), 'in reach').toBe(true)
  let maxTension = 0
  both(Math.round(seconds / DT), () => {
    stepVehicleWinch(winch, puller.chassis, drive, DT, null, towed.chassis)
    maxTension = Math.max(maxTension, winch.tension)
  })
  const out = {
    puller: puller.chassis.translation().z - p0,
    towed: towed.chassis.translation().z - t0,
    gap: Math.hypot(...(['x', 'y', 'z'] as const).map((k) => anchor.position[k] - winch.fairlead[k])),
    maxTension,
    capacity: winch.capacity,
  }
  world.free()
  return out
}

const FREE: DriveInput = { ...IDLE, handbrake: false }
const BRAKED: DriveInput = { ...IDLE, handbrake: true }

describe('towing a vehicle with the winch', () => {
  it('winds a free-rolling sedan in to the 4x4 braked in place', () => {
    const r = tow('independent', 'sedan', 'rear', 10, 15, 1, { puller: BRAKED, towed: FREE })
    expect(r.towed, 'sedan pulled south').toBeGreaterThan(5)
    expect(Math.abs(r.puller)).toBeLessThan(0.5)
    expect(r.gap).toBeLessThan(4)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
  })

  it('winding in on a braked truck drags the light 4x4 to it instead', () => {
    const r = tow('solidAxle', 'truck', 'rear', 10, 15, 1, { puller: FREE, towed: BRAKED })
    expect(r.puller, '4x4 pulled north').toBeLessThan(-4)
    expect(Math.abs(r.towed)).toBeLessThan(0.5)
  })

  it('backs away towing the free sedan on the cable, the drum on its brake', () => {
    const r = tow('independent', 'sedan', 'rear', 3, 12, 0, { puller: { ...FREE, throttle: -1 }, towed: FREE })
    expect(r.puller, '4x4 backed off south').toBeGreaterThan(6)
    expect(r.towed, 'sedan followed').toBeGreaterThan(r.puller - 4)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
  })

  it("stuck 4x4's winch on the truck's front point: the truck backs away and pulls it out, the drum on its brake", () => {
    const r = tow('independent', 'truck', 'front', 5, 10, 0, { puller: FREE, towed: { ...FREE, throttle: -1 } })
    expect(r.towed, 'truck backed off north').toBeLessThan(-8)
    expect(r.puller, '4x4 followed').toBeLessThan(r.towed + 4)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
  })

  it('cannot back away with a braked 10x10 on the cable: too heavy for the 4x4', () => {
    const r = tow('independent', 'military', 'rear', 3, 8, 0, { puller: { ...FREE, throttle: -1 }, towed: BRAKED })
    expect(r.puller).toBeLessThan(1.5)
    expect(Math.abs(r.towed)).toBeLessThan(0.3)
  })
})

/**
 * The player's convoy: `leader` drives north, towing `follower` behind it on the follower's own front
 * winch, hooked to the leader's rear point, its drum on the brake. Nobody drives the follower; with
 * `driver`, the tow driver steers and brakes it; `handbrake`, its parking brake is on.
 * The leader follows `script(t)`.
 * Returns both headings' change, in radians, and the closest the follower's winch came to the leader.
 */
const convoy = (leaderId: Id, followerId: Id, seconds: number, driver: boolean, script: (t: number) => DriveInput, handbrake = false) => {
  const world = createFlatWorld()
  const leader = create(world, leaderId)
  const follower = create(world, followerId)
  const fSpec = VEHICLES[followerId].spec
  const point = VEHICLES[leaderId].spec.towPoints.find((t) => t.label === 'rear')!
  follower.resetPose({ x: 0, y: 1.4, z: 0 }, 0)
  leader.resetPose({ x: 0, y: 1.4, z: fSpec.winches![0]!.mount.z - 4 - point.mount.z }, 0)
  const winch = new Winch(fSpec.winches![0]!, totalMass(fSpec))
  const anchor = towAnchor(leaderId, point)
  const tow = createTowDriver()
  const pull: TowPull = { slack: 0, direction: winch.direction, mount: winch.spec.mount }
  const run = (n: number, hooked: boolean) => {
    for (let i = 0; i < n; i++) {
      leader.step(hooked ? script(i * DT) : IDLE, VEHICLES[leaderId].tuning, DT)
      pull.slack = winch.length - winch.span
      const d = driver && hooked ? driveTowed(tow, pull, follower.chassis.rotation(), VEHICLES[followerId].tuning.maxSteer, follower.forwardSpeed()) : null
      follower.step({ ...IDLE, handbrake: hooked && handbrake, throttle: d?.throttle ?? 0, steer: d?.steer ?? 0 }, VEHICLES[followerId].tuning, DT)
      if (hooked) {
        stepVehicleWinch(winch, follower.chassis, 0, DT, null, leader.chassis)
        closest = Math.min(closest, Math.hypot(anchor.position.x - winch.fairlead.x, anchor.position.z - winch.fairlead.z))
      }
      world.step()
      leader.afterStep()
      follower.afterStep()
    }
  }
  let closest = Infinity
  run(60, false)
  const start = follower.chassis.translation().z
  const h0 = { leader: headingOf(leader.chassis.rotation()), follower: headingOf(follower.chassis.rotation()) }
  stepVehicleWinch(winch, follower.chassis, 0, DT)
  placeTowAnchor(anchor, leader.chassis)
  expect(winch.attach(anchor, winch.fairlead, null, totalMass(VEHICLES[leaderId].spec))).toBe(true)
  run(Math.round(seconds / DT), true)
  const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
  const out = {
    leader: turn(headingOf(leader.chassis.rotation()), h0.leader),
    follower: turn(headingOf(follower.chassis.rotation()), h0.follower),
    closest,
    /** How far the follower went north. */
    towedTravel: start - follower.chassis.translation().z,
  }
  world.free()
  return out
}

/**
 * As in the game's fleet: the truck's rear winch on the 4x4's front point, the 4x4 parked 8.8 m to its
 * left. The truck pulls away at full throttle and turns right at full lock from 3 s, with the 4x4's
 * driver or without. Returns the 4x4's heading change at `at` seconds and the farthest it got from the truck.
 */
const pullAround = (driver: boolean, at: number) => {
  const world = createFlatWorld()
  const truck = create(world, 'truck')
  const car = create(world, 'independent')
  const point = VEHICLES.independent.spec.towPoints.find((t) => t.label === 'front')!
  truck.resetPose({ x: 8.8, y: 1.4, z: 0 }, 0)
  car.resetPose({ x: 0, y: 1.4, z: 0 }, 0)
  const spec = VEHICLES.truck.spec
  const winch = new Winch(spec.winches![1]!, totalMass(spec))
  const anchor = towAnchor('independent', point)
  const tow = createTowDriver()
  const pull: TowPull = { slack: 0, direction: winch.endDirection, mount: point.mount }
  const step = (input: DriveInput, hooked: boolean) => {
    truck.step(input, VEHICLES.truck.tuning, DT)
    pull.slack = winch.length - winch.span
    const d = driver && hooked ? driveTowed(tow, pull, car.chassis.rotation(), VEHICLES.independent.tuning.maxSteer, car.forwardSpeed()) : null
    car.step({ ...FREE, throttle: d?.throttle ?? 0, steer: d?.steer ?? 0 }, VEHICLES.independent.tuning, DT)
    if (hooked) stepVehicleWinch(winch, truck.chassis, 0, DT, null, car.chassis)
    world.step()
    truck.afterStep()
    car.afterStep()
  }
  for (let i = 0; i < 60; i++) step(IDLE, false)
  const h0 = headingOf(car.chassis.rotation())
  stepVehicleWinch(winch, truck.chassis, 0, DT)
  placeTowAnchor(anchor, car.chassis)
  expect(winch.attach(anchor, winch.fairlead, null, totalMass(VEHICLES.independent.spec))).toBe(true)
  let farthest = 0
  for (let i = 0; i < Math.round(at / DT); i++) {
    step({ ...FREE, throttle: 1, steer: i * DT > 3 ? 1 : 0 }, true)
    const a = truck.chassis.translation()
    const b = car.chassis.translation()
    farthest = Math.max(farthest, Math.hypot(a.x - b.x, a.z - b.z))
  }
  const h = headingOf(car.chassis.rotation())
  const out = { turn: Math.atan2(Math.sin(h - h0), Math.cos(h - h0)), farthest }
  world.free()
  return out
}

describe('the tow driver of a vehicle nobody drives', () => {
  // The leader drives off, then turns at a walking pace.
  const turning = (t: number): DriveInput => ({ ...FREE, throttle: 0.5, steer: t > 3 ? 0.6 : 0 })

  it('steers the towed 4x4 along a lightly loaded cable through the turn: without it, the 4x4 rolls straight on', () => {
    const steered = pullAround(true, 6)
    const straight = pullAround(false, 6)
    expect(Math.abs(steered.turn)).toBeGreaterThan(Math.abs(straight.turn) + 0.2)
  })

  it('a parking brake left on: the convoy barely turns', () => {
    expect(Math.abs(convoy('truck', 'independent', 14, true, turning, true).leader)).toBeLessThan(0.5)
  })

  it('brakes the towed 4x4 when the leader stops and the cable slackens: it closes in less than coasting', () => {
    const stopping = (t: number): DriveInput => ({ ...FREE, throttle: t < 5 ? 0.7 : t < 6.5 ? -0.5 : 0 })
    const assisted = convoy('truck', 'independent', 9, true, stopping)
    const coasting = convoy('truck', 'independent', 9, false, stopping)
    expect(assisted.towedTravel).toBeLessThan(coasting.towedTravel - 0.3)
  })
})

describe('tow points', () => {
  for (const id of VEHICLE_IDS)
    it(`${id}: front and rear (centered) and both sides or none, each just outside its face of the body`, () => {
      const { spec } = VEHICLES[id]
      const { min, max } = bodyBounds(spec)
      const at = (label: string) => spec.towPoints.find((t) => t.label === label)!.mount
      const labels = spec.towPoints.map((t) => t.label).sort()
      // The wheel loader has none on its sides.
      expect([['front', 'left', 'rear', 'right'], ['front', 'rear']]).toContainEqual(labels)
      expect(at('front').x).toBe(0)
      expect(at('rear').x).toBe(0)
      const near = (v: number, face: number) => expect(Math.abs(v - face)).toBeLessThan(0.1)
      near(at('front').z, min.z)
      near(at('rear').z, max.z)
      if (labels.length === 2) return
      near(at('left').x, min.x)
      near(at('right').x, max.x)
    })

  // Settled on flat ground: tow eyes low in road cars' bumpers and sills, recovery points on the off-roaders' frames;
  // the rear ones above or below the trailer hitch.
  const HEIGHT: Record<VehicleId, [number, number]> = {
    gt3: [0.15, 0.4],
    sedan: [0.2, 0.45],
    independent: [0.6, 0.95],
    solidAxle: [0.55, 0.9],
    pickup: [0.55, 0.9],
    van: [0.35, 0.75],
    van4x4: [0.5, 0.95],
    truck: [0.45, 0.9],
    tractor: [0.45, 0.8],
    heavyTractor: [0.6, 0.95],
    rigidTruck: [0.35, 0.8],
    military: [0.65, 1.1],
    carrier: [0.55, 1.1],
    bogieCarrier: [0.85, 1.35],
    fastTracked: [0.85, 1.6],
    fastBogie: [1.1, 1.8],
    excavator: [0.9, 1.45],
    crawler: [0.75, 1.3],
    loader: [0.6, 1.3],
  }
  for (const id of VEHICLE_IDS)
    it(`${id}: tow points ${HEIGHT[id][0]}-${HEIGHT[id][1]} m above the ground`, () => {
      const world = createFlatWorld()
      const sim = create(world, id)
      for (let i = 0; i < 240; i++) {
        sim.step(IDLE, VEHICLES[id].tuning, DT)
        world.step()
        sim.afterStep()
      }
      for (const t of VEHICLES[id].spec.towPoints) {
        const a = towAnchor(id, t)
        placeTowAnchor(a, sim.chassis)
        expect(a.position.y, t.label).toBeGreaterThan(HEIGHT[id][0]!)
        expect(a.position.y, t.label).toBeLessThan(HEIGHT[id][1]!)
      }
      world.free()
    })
})
