import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICLES } from '@/game/vehicle'
import { createIndependent, createSolid, run } from '@/game/vehicle/testBench'
import { buildBlockMesh } from './blocks'
import { buildTestLab } from './layout'
import { woodRotation } from './natureStations'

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
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0), body)
  world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices), body)
  for (const w of layout.wood) {
    const q = woodRotation(w)
    world.createCollider(RAPIER.ColliderDesc.cylinder(w.length / 2, w.radius).setTranslation(w.center.x, w.center.y, w.center.z).setRotation(q), body)
  }
  for (const r of layout.rocks)
    world.createCollider(RAPIER.ColliderDesc.convexHull(r.points)!.setTranslation(r.center.x, r.center.y, r.center.z), body)
  return world
}

describe('test lab drive-through', () => {
  for (const id of ['independent', 'solidAxle'] as const)
    it(`${id} crosses every lane without falling through or blowing up`, () => {
      for (const x of [-90, -75, -60, -45, -30, -15, 15, 30, 45, 60, 75, 90]) {
        const world = labWorld()
        const sim = id === 'solidAxle' ? createSolid(world) : createIndependent(world)
        sim.resetPose({ x: x === -60 ? -61.5 : x, y: 1.4, z: -20 }, 0)
        let maxSpeed = 0
        let minY = Infinity
        run(world, sim, VEHICLES[id].tuning, 10, { throttle: 0.8, steer: 0, handbrake: false }, () => {
          const v = sim.chassis.linvel()
          maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z))
          minY = Math.min(minY, sim.chassis.translation().y)
        })
        expect(minY, `lane ${x}`).toBeGreaterThan(0.2)
        expect(maxSpeed, `lane ${x}`).toBeLessThan(30)
        world.free()
      }
    })
})
