import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import { headingOf } from './attitude'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { IDLE, createFlatWorld, createTracked, run } from './testBench'
import type { WheelState } from './types'
import { VEHICLES, type TrackedSpec } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const LOW: DriveInput['drivetrain'] = { ...DEFAULT_DRIVETRAIN, lowRange: true }
const drive = (throttle: number, steer = 0, low = false): DriveInput => ({ throttle, steer, handbrake: false, drivetrain: low ? LOW : DEFAULT_DRIVETRAIN })
const HOLD: DriveInput = { ...IDLE, handbrake: true }
const TRACKED = ['carrier', 'bogieCarrier', 'fastTracked', 'fastBogie', 'excavator', 'crawler'] as const
const specOf = (id: (typeof TRACKED)[number]): TrackedSpec => VEHICLES[id].spec as TrackedSpec

/** A fixed box on the bench's flat ground (its top at y = 0). */
const box = (world: RAPIER.World, center: Vec3, half: Vec3): void => {
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z))
  world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setCollisionGroups(STATIC_COLLIDER_GROUPS), b)
}

const logWorld = (z: number, radius: number): RAPIER.World => {
  const world = createFlatWorld()
  const log = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, radius, z).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }))
  world.createCollider(RAPIER.ColliderDesc.cylinder(4, radius).setCollisionGroups(STATIC_COLLIDER_GROUPS), log)
  return world
}

describe('every tracked vehicle', () => {
  it.each(TRACKED)('%s rolls over a 0.25 m log in low range', (id) => {
    const world = logWorld(-6, 0.25)
    const sim = createTracked(world, 1.1, undefined, id)
    run(world, sim, VEHICLES[id].tuning, 1)
    run(world, sim, VEHICLES[id].tuning, 18, drive(1, 0, true))
    expect(sim.chassis.translation().z).toBeLessThan(-11)
    expect(sim.knockSpeed).toBeLessThan(1)
  })

  it.each(TRACKED)('%s pivots on the spot', (id) => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, id)
    run(world, sim, VEHICLES[id].tuning, 1)
    const before = headingOf(sim.chassis.rotation())
    run(world, sim, VEHICLES[id].tuning, 3, drive(0, 1))
    // The excavator's wide gauge (2.38 m) at 5.6 km/h makes the slowest pivot, about 0.12 rad/s.
    expect(Math.abs(headingOf(sim.chassis.rotation()) - before)).toBeGreaterThan(0.3)
    expect(Math.hypot(sim.chassis.translation().x, sim.chassis.translation().z)).toBeLessThan(1)
  })
})

describe('torsion bars', () => {
  const spec = specOf('fastTracked')
  const T = VEHICLES.fastTracked.tuning

  it('rests each hub over its station, and strokes it up and back along the arm under a load', () => {
    if (spec.suspension.kind !== 'torsion') throw new Error('spec')
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, 'fastTracked')
    run(world, sim, T, 3, HOLD)
    const hub = { x: 0, y: 0, z: 0 }
    sim.hubLocal(2, hub)
    expect(Math.abs(hub.z - spec.axles[1]!.z)).toBeLessThan(0.03)
    const { y, z } = hub
    sim.setPayload(6000, { x: 0, y: 1.15, z: 0 }, 0)
    run(world, sim, T, 3, HOLD)
    sim.hubLocal(2, hub)
    // Up the arc: higher in the hull, and back, at the arm's angle.
    expect(hub.y - y).toBeGreaterThan(0.015)
    expect((hub.z - z) / (hub.y - y)).toBeCloseTo(Math.tan(spec.suspension.armAngle), 1)
  })
})

describe('bogies', () => {
  const spec = specOf('bogieCarrier')
  const T = VEHICLES.bogieCarrier.tuning

  it('shares a beam evenly when one of its wheels stands on a plank, pressing the other down', () => {
    const world = createFlatWorld()
    box(world, { x: -spec.track / 2, y: 0.04, z: spec.axles[0]!.z }, { x: 0.4, y: 0.04, z: 0.12 })
    const sim = createTracked(world, 1.1, undefined, 'bogieCarrier')
    run(world, sim, T, 3, HOLD)
    // The first beam's wheels, and the second beam's back one, all on the left.
    const [front, back, other] = [0, 2, 6].map((i) => sim.wheelStates[i]!) as [WheelState, WheelState, WheelState]
    expect(front.inContact && back.inContact).toBe(true)
    expect(Math.abs(front.load - back.load) / front.load).toBeLessThan(0.05)
    // The beam pivots over the plank: its wheels a plank's height apart, the partner pressed below the
    // other beams' wheels.
    expect(back.suspensionLength - front.suspensionLength).toBeCloseTo(0.08, 1)
    expect(back.suspensionLength).toBeGreaterThan(other.suspensionLength)
  })
})

describe('bogies on torsion arms', () => {
  const spec = specOf('fastBogie')
  const T = VEHICLES.fastBogie.tuning

  it('shares a beam evenly on a plank, its pivot stroking up and back along the arm', () => {
    const world = createFlatWorld()
    box(world, { x: -spec.track / 2, y: 0.04, z: spec.axles[0]!.z }, { x: 0.4, y: 0.04, z: 0.12 })
    const sim = createTracked(world, 1.1, undefined, 'fastBogie')
    run(world, sim, T, 3, HOLD)
    const [front, back] = [0, 2].map((i) => sim.wheelStates[i]!) as [WheelState, WheelState]
    expect(front.inContact && back.inContact).toBe(true)
    expect(Math.abs(front.load - back.load) / front.load).toBeLessThan(0.05)
    // The front left beam's pivot rose over the plank: shorter than the right one's, and its hubs went back.
    expect(sim.pivotLength[0]!).toBeLessThan(sim.pivotLength[1]! - 0.02)
    const hub = (i: number) => sim.hubLocal(i, { x: 0, y: 0, z: 0 })
    expect(hub(0).z - hub(1).z).toBeGreaterThan(0.01)
  })
})

describe('rigid track frames', () => {
  const spec = specOf('crawler')
  const T = VEHICLES.crawler.tuning

  it('twists over a step under one track, every wheel still down', () => {
    const world = createFlatWorld()
    // A 12 cm step under the front half of the left track.
    box(world, { x: -spec.track / 2, y: 0.06, z: -1.4 }, { x: 0.45, y: 0.06, z: 0.8 })
    const sim = createTracked(world, 1.1, undefined, 'crawler')
    run(world, sim, T, 3, HOLD)
    // The left frame's nose up, the right one's down: the right front roller stays on the ground.
    expect(sim.frameAngle).toBeGreaterThan(0.01)
    expect(sim.wheelStates[1]!.inContact).toBe(true)
    // Each frame is straight: its rollers' strokes lie on a line along it (the pads give a little).
    for (const side of [0, 1]) {
      const zs = spec.axles.map((a) => a.z)
      const ls = zs.map((_, a) => sim.wheelStates[a * 2 + side]!.suspensionLength)
      const n = zs.length
      const slope = (ls[n - 1]! - ls[0]!) / (zs[n - 1]! - zs[0]!)
      for (let a = 0; a < n; a++) expect(Math.abs(ls[a]! - (ls[0]! + slope * (zs[a]! - zs[0]!)))).toBeLessThan(0.03)
    }
  })
  it("keeps an excavator's welded frames square to the chassis: the body tilts instead", () => {
    const world = createFlatWorld()
    const exc = specOf('excavator')
    box(world, { x: -exc.track / 2, y: 0.06, z: -1.4 }, { x: 0.45, y: 0.06, z: 0.8 })
    const sim = createTracked(world, 1.1, undefined, 'excavator')
    run(world, sim, VEHICLES.excavator.tuning, 3, HOLD)
    expect(sim.frameAngle).toBe(0)
    const q = sim.chassis.rotation()
    // Rolled toward the right track, the left one riding on the step.
    expect(Math.abs(2 * (q.w * q.z + q.x * q.y))).toBeGreaterThan(0.005)
  })
})

describe('track hulls', () => {
  it('stop the crawler at a step higher than its idlers instead of sinking into it', () => {
    const world = createFlatWorld()
    box(world, { x: 0, y: 0.3, z: -9 }, { x: 4, y: 0.3, z: 3 })
    const sim = createTracked(world, 1.1, undefined, 'crawler')
    const r = specOf('crawler').wheelRadius
    run(world, sim, VEHICLES.crawler.tuning, 1)
    const hub = { x: 0, y: 0, z: 0 }
    let sink = 0
    run(world, sim, VEHICLES.crawler.tuning, 30, drive(0.5, 0, true), () => {
      for (let i = 0; i < sim.wheelStates.length; i++) {
        sim.hubPosition(i, hub)
        if (hub.z < -6 && hub.z > -12) sink = Math.max(sink, 0.6 - (hub.y - r))
      }
    })
    expect(sink).toBeLessThan(0.05)
    expect(sim.chassis.translation().z).toBeGreaterThan(-6)
  })
})

describe('track hulls in a dip', () => {
  // A tilted slab whose top face runs from (z0, y0) ahead (-z), `deg` up (negative: down), `length` long.
  const slab = (world: RAPIER.World, z0: number, y0: number, deg: number, length: number): void => {
    const a = (deg * Math.PI) / 180
    const center = { x: 0, y: y0 + (length / 2) * Math.sin(a) - 0.25 * Math.cos(a), z: z0 - (length / 2) * Math.cos(a) - 0.25 * Math.sin(a) }
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z).setRotation({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }))
    world.createCollider(RAPIER.ColliderDesc.cuboid(4, 0.25, length / 2).setCollisionGroups(STATIC_COLLIDER_GROUPS), b)
  }
  it.each(['fastBogie', 'fastTracked'] as const)('%s drives through a 25° dip up a 35° side: the drums do not stop it', (id) => {
    const world = createFlatWorld()
    const H = 5
    box(world, { x: 0, y: H - 0.25, z: 0 }, { x: 4, y: 0.25, z: 6 })
    const d = (25 * Math.PI) / 180
    const down = 3 / Math.sin(d)
    slab(world, -6, H, -25, down)
    const bottom = -6 - down * Math.cos(d)
    slab(world, bottom, H - 3, 35, 12)
    const sim = createTracked(world, H + 1.1, undefined, id)
    run(world, sim, VEHICLES[id].tuning, 1)
    run(world, sim, VEHICLES[id].tuning, 14, drive(1))
    expect(sim.chassis.translation().z).toBeLessThan(bottom - 6)
  })
})

describe('engine stopped', () => {
  it.each(['bogieCarrier', 'fastBogie'] as const)('%s slows down over a few seconds, then stands', (id) => {
    const world = createFlatWorld()
    const sim = createTracked(world, 1.1, undefined, id)
    const T = VEHICLES[id].tuning
    run(world, sim, T, 1)
    run(world, sim, T, 8, drive(1))
    const v0 = sim.forwardSpeed()
    const off: DriveInput = { ...drive(0), engineOn: false }
    run(world, sim, T, 0.5, off)
    // Not stopped dead like with the parking brake.
    expect(sim.forwardSpeed()).toBeGreaterThan(v0 - 1)
    run(world, sim, T, 25, off)
    expect(Math.abs(sim.forwardSpeed())).toBeLessThan(0.05)
  })
})
