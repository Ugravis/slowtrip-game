import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICLES, totalMass } from '@/game/vehicle'
import { toWorld } from '@/game/vehicle/attitude'
import { createIndependent, createMilitary, createSolid, createTruck, run } from '@/game/vehicle/testBench'
import { Winch, stepVehicleWinch } from '@/game/winch'
import { buildBlockMesh } from './blocks'
import { buildTestLab, labHeightAt } from './layout'
import { woodRotation } from './natureStations'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

beforeAll(async () => {
  await RAPIER.init()
})

const layout = buildTestLab({ wheelBase: 2.9, track: 1.75, width: 1.9 })
const mesh = buildBlockMesh(layout.blocks)
const groundAt = (x: number, z: number) => labHeightAt(layout, x, z)
const DT = 1 / 60

const labWorld = () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = DT
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, -0.5, 0).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  for (const w of layout.wood) {
    const q = woodRotation(w)
    world.createCollider(RAPIER.ColliderDesc.cylinder(w.length / 2, w.radius).setTranslation(w.center.x, w.center.y, w.center.z).setRotation(q).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  }
  for (const r of layout.rocks)
    world.createCollider(RAPIER.ColliderDesc.convexHull(r.points)!.setTranslation(r.center.x, r.center.y, r.center.z).setCollisionGroups(STATIC_COLLIDER_GROUPS), body)
  return world
}

const create = {
  independent: createIndependent,
  solidAxle: createSolid,
  van4x4: (world: RAPIER.World) => createSolid(world, 1.4, undefined, 'van4x4'),
  truck: createTruck,
  military: createMilitary,
} as const
type WinchId = keyof typeof create
const anchor = (id: string) => layout.anchors.find((a) => a.id === id)!

/** Winds winch `index` in for `seconds` toward `anchorId`, engine idle: only the winch moves the vehicle. */
const winchUp = (id: WinchId, start: { x: number; z: number; yaw: number }, anchorId: string, seconds: number, index = 0) => {
  const world = labWorld()
  const sim = create[id](world)
  const { spec, tuning } = VEHICLES[id]
  const winch = new Winch(spec.winches![index]!, totalMass(spec))
  sim.resetPose({ x: start.x, y: groundAt(start.x, start.z) + 1.4, z: start.z }, start.yaw)
  run(world, sim, tuning, 2)
  stepVehicleWinch(winch, sim.chassis, 0, DT, groundAt)
  expect(winch.attach(anchor(anchorId), winch.fairlead, groundAt), 'in reach').toBe(true)
  let maxTension = 0
  let maxSpeed = 0
  run(world, sim, tuning, seconds, { throttle: 0, steer: 0, handbrake: false }, () => {
    stepVehicleWinch(winch, sim.chassis, 1, DT, groundAt)
    maxTension = Math.max(maxTension, winch.tension)
    const v = sim.chassis.linvel()
    maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z))
  })
  const p = sim.chassis.translation()
  const front = toWorld(p, sim.chassis.rotation(), { x: 0, y: 0, z: spec.axles[0]!.z })
  const out = { x: p.x, y: p.y, z: p.z, ground: groundAt(p.x, p.z), frontGround: groundAt(front.x, front.z), maxTension, maxSpeed, length: winch.length, capacity: winch.capacity }
  world.free()
  return out
}

/** Lanes heading south (+Z) from z = 15, except the rocky ramp, heading north. */
const LANE_Z = 15

describe('winch park', () => {
  for (const id of ['independent', 'solidAxle', 'van4x4', 'truck', 'military'] as const)
    it(`${id} winches itself up the 45° wall, the cable over the crest, the pull capped`, () => {
      const mount = VEHICLES[id].spec.winches![0]!.mount
      // Bumper 1.5 m short of the wall foot, facing it.
      const r = winchUp(id, { x: -75, z: LANE_Z - 1.5 + mount.z, yaw: Math.PI }, 'winch-wall-1', 60)
      expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
      expect(r.maxSpeed).toBeLessThan(4)
      // Over the crest (4.6 m): the 10x10's middle stops on its rounding.
      expect(r.ground, 'over the crest').toBeGreaterThan(4)
    })

  it('solidAxle winches itself up the first 1.2 m rocky ledge', () => {
    const mount = VEHICLES.solidAxle.spec.winches![0]!.mount
    // Bumper 1 m short of the ledge foot, facing it.
    const r = winchUp('solidAxle', { x: -100, z: LANE_Z - 1 + mount.z, yaw: Math.PI }, 'winch-ledge-1', 30)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
    expect(r.ground).toBeGreaterThan(1.1)
  })

  it('independent winches itself sideways out of the pit, up its 40° east bank', () => {
    // Middle of the pit, facing its bank on the lane's +t side (-X, the lane heading south).
    const r = winchUp('independent', { x: -145 - 2, z: LANE_Z + 16, yaw: Math.PI / 2 }, 'winch-pit-16', 40)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
    // Wound in to the bollard on the rim (3.5 m up): the front wheels on it, the long pick-up's middle
    // still on the bank's top edge.
    expect(r.frontGround).toBeGreaterThan(3.4)
    expect(r.ground).toBeGreaterThan(2.7)
  })

  for (const id of ['independent', 'solidAxle'] as const)
    it(`${id} winches itself over the logs and through the rocks up the rocky ramp, to a tree on the deck`, () => {
      const mount = VEHICLES[id].spec.winches![0]!.mount
      const tree = layout.anchors.find((a) => a.kind === 'tree' && Math.abs(a.position.x + 45.5) < 0.1 && Math.abs(a.position.z - 19.07) < 0.1)!
      // Bumper at the ramp start line, facing north.
      const r = winchUp(id, { x: -42, z: 36 - mount.z, yaw: 0 }, tree.id, 40)
      expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
      expect(r.ground).toBeGreaterThan(2.9)
    })

  it('truck winches itself backward with its rear winch, down off the wall plateau side', () => {
    // On the floor facing north, its tail 3 m short of the wall foot (the lane heads south): the rear
    // winch pulls it backward up the wall to a plateau bollard.
    const rear = VEHICLES.truck.spec.winches!.find((w) => w.label === 'rear')!
    const index = VEHICLES.truck.spec.winches!.indexOf(rear)
    const r = winchUp('truck', { x: -75, z: LANE_Z - 3 - rear.mount.z, yaw: 0 }, 'winch-wall-1', 60, index)
    expect(r.maxTension).toBeLessThanOrEqual(r.capacity)
    expect(r.ground, 'over the crest').toBeGreaterThan(4)
  })
})
