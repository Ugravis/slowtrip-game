import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { headingOf } from './attitude'
import type { DriveInput } from './driveLogic'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { REVERSE } from './gearbox'
import { mixTracks, trackForceCap } from './hydrostatic'
import { solveTrack } from './trackContact'
import { DT, IDLE, createFlatWorld, createTracked, run } from './testBench'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import { beltLoop, beltPointCount } from './trackLayout'
import { VEHICLES, type TrackedSpec } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

const T = VEHICLES.carrier.tuning
const SPEC = VEHICLES.carrier.spec
if (SPEC.kind !== 'tracked') throw new Error('spec')
const HYDRO = SPEC.transmission.kind === 'hydrostatic' ? SPEC.transmission : (null as never)
const LOW: DriveInput['drivetrain'] = { ...DEFAULT_DRIVETRAIN, lowRange: true }
/**
 * Ground tilted by `slope` (positive: rising ahead, toward -Z), 60 m across: Rapier's sweeps against
 * the bench's 400 m floor tilted are centimeters off, which the belt slabs read as bumps.
 */
const slopeWorld = (slope: number): RAPIER.World => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = DT
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation({ x: Math.sin(slope / 2), y: 0, z: 0, w: Math.cos(slope / 2) }))
  world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0).setCollisionGroups(STATIC_COLLIDER_GROUPS), ground)
  return world
}

const drive = (throttle: number, steer = 0, low = false): DriveInput => ({ throttle, steer, handbrake: false, drivetrain: low ? LOW : DEFAULT_DRIVETRAIN })

describe('mixTracks', () => {
  const mix = (t: number, s: number) => mixTracks(t, s, [0, 0])
  it('runs both belts with the throttle', () => {
    expect(mix(1, 0)).toEqual([1, 1])
    expect(mix(-0.5, 0)).toEqual([-0.5, -0.5])
  })
  it('slows the inner belt to turn, like a wheel', () => {
    const [l, r] = mix(1, 1)
    expect(l).toBe(1)
    expect(r).toBeGreaterThan(0.5)
    expect(r).toBeLessThan(1)
    // Backing up with the steer right swings the nose left, like a car: the left belt runs back faster.
    const [bl, br] = mix(-1, 1)
    expect(bl).toBeLessThan(br)
  })
  it('counter-rotates the belts at a standstill', () => {
    const [l, r] = mix(0, 1)
    expect(l).toBeGreaterThan(0)
    expect(r).toBeCloseTo(-l)
  })
})

describe('trackForceCap', () => {
  it('is the relief pressure at low speed, then the engine power', () => {
    expect(trackForceCap(HYDRO, false, 0)).toBeCloseTo(HYDRO.maxForce / 2)
    expect(trackForceCap(HYDRO, true, 0)).toBeCloseTo((HYDRO.maxForce * HYDRO.lowRangeRatio) / 2)
    expect(trackForceCap(HYDRO, false, 3)).toBeCloseTo(HYDRO.power / 2 / 3)
  })
})

describe('solveTrack', () => {
  const base = { load: 10000, vLong: 0, vLat: 0, gLong: 0, gLat: 0, belt: 0, cap: 1e6, massShare: 100, friction: 1, sideFriction: 0.6, rolling: 0, dt: DT }
  it('carries the contact at the belt speed', () => {
    const out = solveTrack({ ...base, belt: 0.5 })
    expect(out.longImpulse).toBeCloseTo(50)
    expect(out.slipping).toBe(false)
  })
  it('is bounded by the motor cap', () => {
    expect(solveTrack({ ...base, belt: 2, cap: 3000 }).longImpulse).toBeCloseTo(3000 * DT)
  })
  it('skids across sooner than it slips along', () => {
    const along = solveTrack({ ...base, belt: 1.5 })
    const across = solveTrack({ ...base, vLat: 1.5 })
    expect(along.skidding).toBe(false)
    expect(across.skidding).toBe(true)
    expect(Math.abs(across.latImpulse)).toBeCloseTo(0.6 * 10000 * DT)
  })
})

describe('TrackedVehicle', () => {
  it('settles level on its road wheels', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 3)
    const p = { ...sim.chassis.translation() }
    expect(sim.wheelStates.every((s) => s.inContact)).toBe(true)
    // Ground about 1 m under the chassis origin.
    expect(p.y).toBeGreaterThan(0.9)
    expect(p.y).toBeLessThan(1.1)
    run(world, sim, T, 1)
    expect(Math.abs(sim.chassis.translation().y - p.y)).toBeLessThan(0.001)
  })

  it('reaches its top speed, and half of it in low range', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 8, drive(1))
    expect(sim.forwardSpeed()).toBeGreaterThan(0.9 * HYDRO.maxSpeed)
    expect(sim.forwardSpeed()).toBeLessThan(1.02 * HYDRO.maxSpeed)
    run(world, sim, T, 6, drive(1, 0, true))
    expect(sim.forwardSpeed()).toBeCloseTo(HYDRO.maxSpeed / HYDRO.lowRangeRatio, 0)
  })

  it('stops when the stick is released, and backs up', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 5, drive(1))
    run(world, sim, T, 3, IDLE)
    expect(Math.abs(sim.forwardSpeed())).toBeLessThan(0.05)
    run(world, sim, T, 4, drive(-1))
    expect(sim.forwardSpeed()).toBeLessThan(-1)
    expect(sim.drivetrain.gearbox.gear).toBe(REVERSE)
  })

  it('pivots on the spot', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    const start = { ...sim.chassis.translation() }
    const h0 = headingOf(sim.chassis.rotation())
    run(world, sim, T, 3, drive(0, 1))
    const p = sim.chassis.translation()
    const turned = headingOf(sim.chassis.rotation()) - h0
    expect(Math.abs(turned)).toBeGreaterThan(0.5)
    expect(Math.hypot(p.x - start.x, p.z - start.z)).toBeLessThan(0.5)
    // Nose toward the steer: clockwise seen from above, at a heavy vehicle's pace.
    const yaw = sim.chassis.angvel().y
    expect(yaw).toBeLessThan(0)
    expect(-yaw).toBeLessThan((30 * Math.PI) / 180)
  })

  it('stops turning soon after the steer is let go', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 3, drive(1))
    run(world, sim, T, 2, drive(1, 1))
    run(world, sim, T, 0.3, drive(1))
    const h0 = headingOf(sim.chassis.rotation())
    run(world, sim, T, 1, drive(1))
    expect(Math.abs(headingOf(sim.chassis.rotation()) - h0)).toBeLessThan(0.03)
  })

  it('keeps turning the same way when the throttle is let go backing up', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 4, drive(-1, 1))
    // Backing up, the nose swings away from the steer: counter-clockwise seen from above.
    expect(sim.chassis.angvel().y).toBeGreaterThan(0)
    run(world, sim, T, 0.3, drive(0, 1))
    expect(sim.forwardSpeed()).toBeLessThan(-0.2)
    expect(sim.chassis.angvel().y).toBeGreaterThan(0)
    // Stopped, still the same way until the steer is let go; then a fresh pivot turns toward it.
    run(world, sim, T, 4, drive(0, 1))
    expect(Math.abs(sim.forwardSpeed())).toBeLessThan(0.2)
    expect(sim.chassis.angvel().y).toBeGreaterThan(0)
    run(world, sim, T, 1, IDLE)
    run(world, sim, T, 2, drive(0, 1))
    expect(sim.chassis.angvel().y).toBeLessThan(0)
  })

  it('turns the cab wheel with the steer', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1, drive(0, 1))
    expect(sim.steering.lead).toBeCloseTo(T.maxSteer)
  })

  it('works the engine as hard as the tracks load it', () => {
    const world = slopeWorld(0.3)
    const sim = createTracked(world, 2)
    run(world, sim, T, 1)
    // High range up 17°: the climb takes about all of the power.
    run(world, sim, T, 7, drive(1))
    expect(sim.drivetrain.gearbox.throttle).toBeGreaterThan(0.8)
    expect(sim.drivetrain.gearbox.rpm).toBeLessThanOrEqual(SPEC.gearbox.peakRpm)
  })

  it('turns while driving', () => {
    const world = createFlatWorld()
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 3, drive(0.5))
    const h0 = headingOf(sim.chassis.rotation())
    run(world, sim, T, 2, drive(0.5, 1))
    expect(Math.abs(headingOf(sim.chassis.rotation()) - h0)).toBeGreaterThan(0.4)
    expect(sim.forwardSpeed()).toBeGreaterThan(1)
  })

  it('holds still on a 25° slope with the stick released', () => {
    const world = slopeWorld(0.44)
    const sim = createTracked(world, 2)
    run(world, sim, T, 4)
    const z0 = sim.chassis.translation().z
    run(world, sim, T, 4)
    expect(Math.abs(sim.chassis.translation().z - z0)).toBeLessThan(0.02)
  })

  it('climbs a 25° slope at a steady, power-limited pace', () => {
    const world = slopeWorld(0.44)
    const sim = createTracked(world, 2)
    run(world, sim, T, 2)
    let peak = 0
    run(world, sim, T, 6, drive(1), () => {
      peak = Math.max(peak, sim.forwardSpeed())
    })
    const v = sim.forwardSpeed()
    // All of the power on the climb: m g (sin + rolling) v ≈ P.
    expect(v).toBeGreaterThan(1.8)
    expect(peak - v).toBeLessThan(0.2)
    expect(sim.drivetrain.load).toBeGreaterThan(0.9)
  })

  it('climbs a 25° slope in low range', () => {
    // A positive tilt raises the ground ahead (-Z).
    const world = slopeWorld(0.44)
    const sim = createTracked(world, 2)
    run(world, sim, T, 2)
    const y0 = sim.chassis.translation().y
    run(world, sim, T, 6, drive(1, 0, true))
    expect(sim.chassis.translation().y - y0).toBeGreaterThan(1.5)
  })

  /** Flat ground with a log of `radius` lying across the way, `z` meters ahead (-Z). */
  const logWorld = (z: number, radius: number) => {
    const world = createFlatWorld()
    const log = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, radius, z).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }))
    world.createCollider(RAPIER.ColliderDesc.cylinder(4, radius).setCollisionGroups(STATIC_COLLIDER_GROUPS), log)
    return world
  }

  it.each([0.15, 0.25, 0.4])('rolls over a log %s m in radius, forward and back', (radius) => {
    const world = logWorld(-6, radius)
    const sim = createTracked(world)
    run(world, sim, T, 1)
    run(world, sim, T, 10, drive(1, 0, true))
    expect(sim.chassis.translation().z).toBeLessThan(-11)
    run(world, sim, T, 12, drive(-1, 0, true))
    expect(sim.chassis.translation().z).toBeGreaterThan(-1)
    expect(sim.knockSpeed).toBeLessThan(1)
  })

  it('lifts the hull rather than letting a log sink into a bottomed road wheel', () => {
    const world = logWorld(-6, 0.25)
    const sim = createTracked(world)
    run(world, sim, T, 1)
    let deepest = 0
    const spec = SPEC
    run(world, sim, T, 10, drive(1, 0, true), () => {
      for (let i = 0; i < sim.wheels.length; i++) {
        // Belt underside under each hub against the log's top, wherever the hub is over the log.
        const hub = sim.hubPosition(i, { x: 0, y: 0, z: 0 })
        if (Math.abs(hub.z + 6) < 0.05) deepest = Math.max(deepest, 0.5 - (hub.y - spec.wheelRadius))
      }
    })
    expect(deepest).toBeLessThan(0.05)
  })
})

describe('tracked lamps', () => {
  // Each lamp's center on a face of one of the body's boxes, within the box's outline there.
  const onFace = (p: { x: number; y: number; z: number }, body: readonly { halfExtents: { x: number; y: number; z: number }; center: { x: number; y: number; z: number } }[]) =>
    body.some(({ halfExtents: h, center: c }) => Math.abs(Math.abs(p.z - c.z) - h.z) < 0.03 && Math.abs(p.x - c.x) <= h.x && Math.abs(p.y - c.y) <= h.y)
  for (const [id, { spec }] of Object.entries(VEHICLES))
    if (spec.kind === 'tracked')
      it(`${id}: head and tail lamps set on the body, both sides`, () => {
        const lamps = spec.lamps!
        for (const p of [lamps.head, lamps.tail])
          for (const side of [-1, 1]) expect(onFace({ ...p, x: side * p.x }, spec.body)).toBe(true)
      })
})

describe('belt loop', () => {
  it('runs over a log touched between two road wheels, straight between them otherwise', () => {
    const idler = { y: 0, z: -1, radius: 0.3 }
    const sprocket = { y: 0, z: 1, radius: 0.3 }
    const roadZ = [-0.5, 0, 0.5]
    const hubs = [-0.2, -0.2, -0.2]
    const n = beltPointCount(3)
    const out = new Float32Array(n * 2)
    const along = new Float32Array(n)
    const gapY = (touch?: number[]) => {
      beltLoop(idler, sprocket, roadZ, hubs, 0.2, 0.02, out, along, touch)
      // Points: the sprocket's arc, then rear wheel, gap, middle wheel, gap (the front one), front wheel.
      const ys: number[] = []
      for (let i = 0; i < n; i++) if (Math.abs(out[i * 2]! + 0.25) < 0.2 && out[i * 2]! > -0.5 && out[i * 2]! < 0) ys.push(out[i * 2 + 1]!)
      return Math.max(...ys)
    }
    expect(gapY()).toBeCloseTo(-0.42, 5)
    // A log's top 10 cm up, touched by the middle wheel's stretch 20 cm ahead of its hub.
    expect(gapY([NaN, NaN, -0.2, -0.3, NaN, NaN])).toBeCloseTo(-0.42 + (0.25 / 0.3) * 0.14, 5)
    // Eased: half way there on the first frame.
    const lift = new Float32Array(3)
    beltLoop(idler, sprocket, roadZ, hubs, 0.2, 0.02, out, along, [NaN, NaN, -0.2, -0.3, NaN, NaN], lift, 0.5)
    expect(lift[0]).toBeCloseTo(((0.25 / 0.3) * 0.14) / 2, 5)
  })
})

describe('body over the tracks', () => {
  /** The belt as `TrackedRig` draws it: this thick round the drums. */
  const BELT = 0.06
  it.each(['fastTracked', 'fastBogie'] as const)('%s: every volume over a belt clears its top run by 8 cm', (id) => {
    const spec = VEHICLES[id].spec as TrackedSpec
    const top = Math.max(spec.sprocket.y + spec.sprocket.radius, spec.idler.y + spec.idler.radius) + BELT
    const inner = spec.track / 2 - spec.wheelWidth / 2
    const [front, back] = [Math.min(spec.sprocket.z, spec.idler.z), Math.max(spec.sprocket.z, spec.idler.z)]
    const over = spec.body.filter((v) => v.halfExtents.x > inner && v.center.z - v.halfExtents.z < back && v.center.z + v.halfExtents.z > front)
    expect(over.length).toBeGreaterThan(0)
    for (const v of over) expect(v.center.y - v.halfExtents.y - top).toBeGreaterThanOrEqual(0.08 - 1e-9)
  })
})
