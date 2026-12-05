import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICLES } from '@/game/vehicle'
import { createIndependent, createMilitary, createSolid, createTruck, run } from '@/game/vehicle/testBench'
import { buildBlockMesh } from './blocks'
import { buildTestLab } from './layout'
import { woodRotation } from './natureStations'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

beforeAll(async () => {
  await RAPIER.init()
})

const layout = buildTestLab({ wheelBase: 2.9, track: 1.75, width: 1.9 })
const mesh = buildBlockMesh(layout.blocks)

/** Same static colliders as the scene: floor slab, blocks trimesh, rock hulls. */
const labWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  for (const w of layout.wood) {
    const q = woodRotation(w)
    world.createCollider(RAPIER.ColliderDesc.cylinder(w.length / 2, w.radius).setTranslation(w.center.x, w.center.y, w.center.z).setRotation(q).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  }
  for (const r of layout.rocks)
    world.createCollider(RAPIER.ColliderDesc.convexHull(r.points)!.setTranslation(r.center.x, r.center.y, r.center.z).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  return world
}

describe('test lab drive-through', () => {
  for (const id of ['gt3', 'sedan', 'independent', 'solidAxle', 'truck', 'military'] as const)
    it(`${id} crosses every lane without falling through or blowing up`, () => {
      for (const x of [-90, -75, -60, -45, -30, -15, 15, 30, 45, 60, 75, 90, 105]) {
        const world = labWorld()
        const sim = id === 'military' ? createMilitary(world) : id === 'truck' ? createTruck(world) : id === 'solidAxle' ? createSolid(world) : createIndependent(world, 1.2, undefined, id)
        sim.resetPose({ x: x === -60 ? -61.5 : x, y: 1.4, z: -20 }, 0)
        let maxSpeed = 0
        let minY = Infinity
        run(world, sim, VEHICLES[id].tuning, 10, { throttle: 0.8, steer: 0, handbrake: false }, () => {
          // Fast cars run off the 200 m floor slab before the end: only the lane counts.
          if (sim.chassis.translation().z < -195) return
          const v = sim.chassis.linvel()
          maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z))
          minY = Math.min(minY, sim.chassis.translation().y)
        })
        expect(minY, `lane ${x}`).toBeGreaterThan(0.2)
        // Below the top speed with some margin: nothing flung the vehicle.
        expect(maxSpeed, `lane ${x}`).toBeLessThan(Math.max(30, VEHICLES[id].tuning.maxSpeed + 8))
        world.free()
      }
    })
})

// Massless independent wheels used to hop onto a log in one step, and the damper turned that into a
// launch (3 to 6 m/s upward). Climbing logs must lurch like the solid axles do, not jump.
describe('forest trail logs', () => {
  it('independent rolls over the logs without being thrown up', () => {
    const world = labWorld()
    const sim = createIndependent(world)
    sim.resetPose({ x: 45, y: 1.4, z: -20 }, 0)
    let maxVy = 0
    run(world, sim, VEHICLES.independent.tuning, 20, { throttle: 0.6, steer: 0, handbrake: false }, () => {
      maxVy = Math.max(maxVy, sim.chassis.linvel().y)
    })
    expect(maxVy).toBeLessThan(2.5)
    // Over the logs (every 10 m from z = -90), not stuck at one.
    expect(sim.chassis.translation().z).toBeLessThan(-125)
    world.free()
  })
})


// A bottomed tire stopped its wheel end with an impulse sized for the whole axle mass, though the
// axle rolls about its middle: the wheel was thrown back up past the bump stops, the body with it.
describe('steps lane', () => {
  it('solid axle climbs the steps without being thrown', () => {
    const world = labWorld()
    const sim = createSolid(world)
    sim.resetPose({ x: -30, y: 1.4, z: -20 }, 0)
    const { tuning } = VEHICLES.solidAxle
    const input = { throttle: 0.4, steer: 0, handbrake: false }
    let vy = 0
    let peak = 0
    run(world, sim, tuning, 40, input, () => {
      input.throttle = Math.min(1, Math.max(0, 0.3 + (4 - sim.forwardSpeed()) * 0.4))
      const v = sim.chassis.linvel().y
      if (sim.chassis.translation().z < -20) peak = Math.max(peak, Math.abs(v - vy) * 60)
      vy = v
    })
    expect(peak).toBeLessThan(60)
    world.free()
  })
})
