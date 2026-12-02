import RAPIER, { type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { rotate } from './attitude'
import { DEFAULT_DRIVETRAIN } from './drivetrain'
import { DT, G, createIndependent, createSolid, run } from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, buildWheelSpecs, type VehicleId } from './vehicleConfig'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

beforeAll(async () => {
  await RAPIER.init()
})

const FACE = -5
const LENGTH = 20

/** Ground plus a block of height `h` from z = FACE toward -Z: a cuboid, or a triangle mesh like the lab's. */
const blockWorld = (h: number, mesh: boolean): World => {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0).setCollisionGroups(STATIC_COLLIDER_GROUPS), fixed)
  if (mesh) {
    // A closed box mesh, like the lab's height blocks: a shape query meets one triangle of it only.
    const [x0, x1, z0, z1] = [-LENGTH, LENGTH, FACE - LENGTH, FACE]
    const v = new Float32Array([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1, x0, h, z0, x1, h, z0, x1, h, z1, x0, h, z1])
    const f = new Uint32Array([4, 6, 5, 4, 7, 6, 3, 2, 6, 3, 6, 7, 0, 4, 5, 0, 5, 1, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2])
    world.createCollider(RAPIER.ColliderDesc.trimesh(v, f).setCollisionGroups(STATIC_COLLIDER_GROUPS), fixed)
  } else world.createCollider(RAPIER.ColliderDesc.cuboid(LENGTH, h / 2, LENGTH / 2).setTranslation(0, h / 2, FACE - LENGTH / 2).setCollisionGroups(STATIC_COLLIDER_GROUPS), fixed)
  return world
}

/** How deep the tread circle (in the wheel plane) reaches into the block, in meters. */
const depthInBlock = (hub: Vec3, axis: Vec3, r: number, h: number): number => {
  const d = axis.y
  const ul = Math.hypot(-d * axis.x, 1 - d * axis.y, -d * axis.z)
  const u = { x: (-d * axis.x) / ul, y: (1 - d * axis.y) / ul, z: (-d * axis.z) / ul }
  const w = { x: axis.y * u.z - axis.z * u.y, y: axis.z * u.x - axis.x * u.z, z: axis.x * u.y - axis.y * u.x }
  let worst = 0
  for (let k = 0; k < 64; k++) {
    const c = Math.cos((k / 64) * 2 * Math.PI)
    const s = Math.sin((k / 64) * 2 * Math.PI)
    const p = { x: hub.x + r * (c * u.x + s * w.x), y: hub.y + r * (c * u.y + s * w.y), z: hub.z + r * (c * u.z + s * w.z) }
    const inside = Math.min(FACE - p.z, p.z - FACE + LENGTH, h - p.y, LENGTH - Math.abs(p.x))
    worst = Math.max(worst, inside)
  }
  return worst
}

/** Steps an intrusion must last to count: a wheel dropping beside a face is eased out within them. */
const LASTING = 15

/**
 * Full throttle into the block, the vehicle turned `yaw` degrees from it: deepest tire intrusion
 * held for `LASTING` steps (what the eye sees as a wheel sunk in the face).
 */
const intrusion = (id: VehicleId, make: (w: World) => VehicleSim, h: number, yaw: number, mesh: boolean): number => {
  const { tuning, spec } = VEHICLES[id]
  const world = blockWorld(h, mesh)
  const sim = make(world)
  sim.resetPose({ x: 0, y: 1.2, z: 0 }, (yaw * Math.PI) / 180)
  run(world, sim, tuning, 1.5)
  const wheels = buildWheelSpecs(spec)
  const axles = (sim as unknown as { axles?: RAPIER.RigidBody[] }).axles
  const drivetrain = { ...DEFAULT_DRIVETRAIN, allWheelDrive: true, diffLock: true, lowRange: true }
  let worst = 0
  const recent = wheels.map(() => [] as number[])
  run(world, sim, tuning, 4, { throttle: 1, steer: 0, handbrake: false, drivetrain }, () => {
    wheels.forEach((w, i) => {
      const body = axles ? axles[w.axle]! : sim.chassis
      const q = body.rotation()
      const p = body.translation()
      const m = rotate(q, axles ? w.mount : { ...w.mount, y: w.mount.y - sim.wheelStates[i]!.suspensionLength })
      const steer = sim.wheelStates[i]!.steer
      const axis = rotate(q, { x: Math.cos(steer), y: 0, z: Math.sin(steer) })
      const last = recent[i]!
      last.push(depthInBlock({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z }, axis, spec.wheelRadius, h))
      if (last.length > LASTING) last.shift()
      if (last.length === LASTING) worst = Math.max(worst, Math.min(...last))
    })
  })
  world.free()
  return worst
}

// The wheel sweeps only look along the suspension: a face met at an angle, or one taller than they
// start, let the tires sink through it (0.45 m deep, the hub ending under the block's top).
describe.each([
  ['box', false],
  ['mesh', true],
] as const)('tires against %s block faces', (_, mesh) => {
  it('solid axle 4x4 stays out of a 45 cm block met at 30°', () => {
    expect(intrusion('solidAxle', (w) => createSolid(w), 0.45, 30, mesh)).toBeLessThan(0.1)
  })

  it('solid axle 4x4 stays out of a 60 cm block met at 60°', () => {
    expect(intrusion('solidAxle', (w) => createSolid(w), 0.6, 60, mesh)).toBeLessThan(0.1)
  })

  it('independent 4x4 stays out of a 90 cm block met head-on', () => {
    expect(intrusion('independent', (w) => createIndependent(w), 0.9, 0, mesh)).toBeLessThan(0.1)
  })

  it('independent 4x4 stays out of a 45 cm block met at 30°', () => {
    expect(intrusion('independent', (w) => createIndependent(w), 0.45, 30, mesh)).toBeLessThan(0.1)
  })
})
