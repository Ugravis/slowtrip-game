import RAPIER, { type RigidBody, type World } from '@dimforge/rapier3d-compat'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'
import { attitudeOf, dot, rotate } from './attitude'
import type { DriveInput } from './driveLogic'
import type { IndependentVehicle } from './independentVehicle'
import { createIndependentSim } from './articulatedVehicle'
import { TrackedVehicle } from './trackedVehicle'
import { SolidAxleVehicle } from './solidAxleVehicle'
import type { VehicleSim } from './types'
import { VEHICLES, axleRestOffset, type SolidAxleSpec, type TrackedSpec, type VehicleId, type VehicleTuning } from './vehicleConfig'

/**
 * Headless Rapier test bench for the vehicle sims (tests only): worlds, vehicle
 * factories and ride measurements. Call `await RAPIER.init()` first.
 */
export const DT = 1 / 60
export const G = 9.81
export const IDLE: DriveInput = { throttle: 0, steer: 0, handbrake: false }

/** World with a large flat ground (top at y = 0), optionally tilted around X (nose-down toward -Z). */
export const createFlatWorld = (slope = 0): World => {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const q = { x: Math.sin(slope / 2), y: 0, z: 0, w: Math.cos(slope / 2) }
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation(q))
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setCollisionGroups(STATIC_COLLIDER_GROUPS), ground)
  return world
}

/**
 * Washboard track along -Z: crossing waves of different phase left and right,
 * so it excites heave, pitch and roll. Flat for the first meters.
 */
export const createBumpyWorld = (amplitude = 0.08): World => {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const cell = 0.4
  const nx = 100
  const nz = 400
  const vertices = new Float32Array((nx + 1) * (nz + 1) * 3)
  const indices = new Uint32Array(nx * nz * 6)
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) * cell
      const z = 20 - j * cell
      const ramp = Math.min(1, Math.max(0, (10 - z) / 10))
      const h =
        ramp * amplitude * (Math.sin((2 * Math.PI * z) / 3.3 + 1.1 * x) + 0.7 * Math.sin((2 * Math.PI * z) / 1.9 - 1.6 * x))
      const k = (j * (nx + 1) + i) * 3
      vertices[k] = x
      vertices[k + 1] = h
      vertices[k + 2] = z
    }
  }
  let t = 0
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      const b = a + 1
      const c = a + nx + 1
      const d = c + 1
      indices.set([a, c, b, b, c, d], t)
      t += 6
    }
  }
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setCollisionGroups(STATIC_COLLIDER_GROUPS), ground)
  return world
}

/**
 * Rock garden along -Z from z = -8 to -78: 220 rounded rocks up to `height` tall (40-100 % of it),
 * 0.2-0.55 m in radius, scattered over 6 m. Their steep rims are what a tire meets on real rocks.
 */
export const createRockWorld = (height: number, seed = 1): World => {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const rocks = Array.from({ length: 220 }, () => ({ x: (rnd() - 0.5) * 6, z: -8 - rnd() * 70, r: 0.2 + rnd() * 0.35, h: height * (0.4 + rnd() * 0.6) }))
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const cell = 0.12
  const nx = 80
  const nz = 750
  const vertices = new Float32Array((nx + 1) * (nz + 1) * 3)
  const indices = new Uint32Array(nx * nz * 6)
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) * cell
      const z = 10 - j * cell
      let y = 0
      for (const r of rocks) {
        const d2 = ((x - r.x) ** 2 + (z - r.z) ** 2) / (r.r * r.r)
        if (d2 < 1) y = Math.max(y, r.h * Math.sqrt(1 - d2))
      }
      vertices.set([x, y, z], (j * (nx + 1) + i) * 3)
    }
  let t = 0
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      indices.set([a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2], t)
      t += 6
    }
  world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setCollisionGroups(STATIC_COLLIDER_GROUPS), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()))
  return world
}

/** Flat ground (top at y = 0) with one rounded rock across both wheel tracks, centered at `z`. */
export const createBoulderWorld = (z: number, radius: number, height: number): World => {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 })
  world.timestep = DT
  const cell = 0.05
  const nx = 80
  const nz = 600
  const vertices = new Float32Array((nx + 1) * (nz + 1) * 3)
  const indices = new Uint32Array(nx * nz * 6)
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) * cell
      const zz = 5 - j * cell
      const d2 = (zz - z) ** 2 / (radius * radius)
      vertices.set([x, d2 < 1 ? height * Math.sqrt(1 - d2) : 0, zz], (j * (nx + 1) + i) * 3)
    }
  let t = 0
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      indices.set([a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2], t)
      t += 6
    }
  world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setCollisionGroups(STATIC_COLLIDER_GROUPS), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()))
  return world
}

const createChassis = (world: World, y: number, id: VehicleId): RigidBody => {
  const spec = VEHICLES[id].spec
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, y, 0).setCanSleep(true))
  for (const { halfExtents: h, center: o, hull } of spec.body) {
    const desc = hull ? RAPIER.ColliderDesc.convexHull(new Float32Array(hull.flatMap((p) => [p.x - o.x, p.y - o.y, p.z - o.z])))! : RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z)
    world.createCollider(desc.setTranslation(o.x, o.y, o.z).setDensity(0).setCollisionGroups((0b10 << 16) | 0xffff), body)
  }
  return body
}

export const createIndependent = (
  world: World,
  y = 1.2,
  tuning?: VehicleTuning,
  id: VehicleId = 'independent',
): IndependentVehicle => {
  const { spec } = VEHICLES[id]
  if (spec.kind !== 'independent') throw new Error('spec')
  return createIndependentSim(world, RAPIER, createChassis(world, y, id), spec, tuning ?? VEHICLES[id].tuning)
}

/** A tracked vehicle (the carrier by default): one chassis body, road wheels sprung from it; `spec` overrides its own. */
export const createTracked = (world: World, y = 1.1, tuning?: VehicleTuning, id: VehicleId = 'carrier', spec?: TrackedSpec): TrackedVehicle => {
  const own = VEHICLES[id].spec
  if (own.kind !== 'tracked') throw new Error('spec')
  return new TrackedVehicle(world, RAPIER, createChassis(world, y, id), spec ?? own, tuning ?? VEHICLES[id].tuning)
}

/** Same bodies, colliders and collision groups as the scene. */
export const createSolid = (
  world: World,
  y = 1.2,
  tuning?: VehicleTuning,
  id: VehicleId = 'solidAxle',
): SolidAxleVehicle => {
  const spec = VEHICLES[id].spec as SolidAxleSpec
  const t = tuning ?? VEHICLES[id].tuning
  const chassis = createChassis(world, y, id)
  const axleGroups = (0b100 << 16) | 0b101
  const axles = spec.axles.map((_, i) => {
    const o = axleRestOffset(spec, t, i)
    const axle = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.x, y + o.y, o.z).setCanSleep(true))
    const h = spec.housingHalfExtents
    world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(0).setCollisionGroups(axleGroups), axle)
    world.createCollider(RAPIER.ColliderDesc.ball(spec.diffRadius).setDensity(0).setCollisionGroups(axleGroups), axle)
    return axle
  })
  return new SolidAxleVehicle(world, RAPIER, chassis, axles, spec, t)
}

export const createTruck = (world: World, y = 1.4, tuning?: VehicleTuning): SolidAxleVehicle => createSolid(world, y, tuning, 'truck')

export const createMilitary = (world: World, y = 1.7, tuning?: VehicleTuning): SolidAxleVehicle =>
  createSolid(world, y, tuning, 'military')

export const run = (
  world: World,
  sim: VehicleSim,
  tuning: VehicleTuning,
  seconds: number,
  input: DriveInput = IDLE,
  onStep?: () => void,
): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    sim.step(input, tuning, DT)
    world.step()
    sim.afterStep()
    onStep?.()
  }
}

export interface RideStats {
  /** RMS body pitch / roll rates, in rad/s. */
  pitchRate: number
  rollRate: number
  /** RMS vertical acceleration of the body, in m/s². */
  heaveAccel: number
  /** Extreme body angles relative to the start of the measure, in radians. */
  maxPitch: number
  maxRoll: number
}

/** Samples body motion every step while `drive` runs. */
export const measureRide = (world: World, sim: VehicleSim, tuning: VehicleTuning, seconds: number, input: DriveInput): RideStats => {
  let n = 0
  let p2 = 0
  let r2 = 0
  let a2 = 0
  let maxPitch = 0
  let maxRoll = 0
  const start = attitudeOf(sim.chassis.rotation())
  let vy = sim.chassis.linvel().y
  run(world, sim, tuning, seconds, input, () => {
    const q = sim.chassis.rotation()
    const w = sim.chassis.angvel()
    const pitchRate = dot(w, rotate(q, { x: 1, y: 0, z: 0 }))
    const rollRate = dot(w, rotate(q, { x: 0, y: 0, z: 1 }))
    const v = sim.chassis.linvel().y
    const a = (v - vy) / DT
    vy = v
    const att = attitudeOf(q)
    maxPitch = Math.max(maxPitch, Math.abs(att.pitch - start.pitch))
    maxRoll = Math.max(maxRoll, Math.abs(att.roll - start.roll))
    p2 += pitchRate * pitchRate
    r2 += rollRate * rollRate
    a2 += a * a
    n++
  })
  return {
    pitchRate: Math.sqrt(p2 / n),
    rollRate: Math.sqrt(r2 / n),
    heaveAccel: Math.sqrt(a2 / n),
    maxPitch,
    maxRoll,
  }
}
