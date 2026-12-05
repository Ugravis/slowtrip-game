import RAPIER, { type RigidBody, type World } from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { ImpactAbsorber } from './impactAbsorber'

beforeAll(async () => {
  await RAPIER.init()
})

const DT = 1 / 60
// Rock face rising toward the body: normal up and back (+Z), about 37° from vertical.
const FACE_TILT = Math.asin(0.6)

/** A bare 1800 kg body box, sliding along -Z toward a fixed rock face. */
const crashScene = (speed: number, gravity = 0): { world: World; body: RigidBody } => {
  const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 })
  world.timestep = DT
  const rock = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(0, 0.4 - 0.8 * 0.5, -4 - 0.6 * 0.5)
      .setRotation({ x: Math.sin(FACE_TILT / 2), y: 0, z: 0, w: Math.cos(FACE_TILT / 2) }),
  )
  world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.5, 2), rock)
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.5, 0).setLinvel(0, 0, -speed))
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.3, 2.4).setDensity(1800 / (2 * 0.6 * 4.8)).setFriction(0.6), body)
  return { world, body }
}

const kinetic = (b: RigidBody): number => {
  const v = b.linvel()
  const w = b.angvel()
  const i = b.effectiveAngularInertia()
  const iw = {
    x: i.m11 * w.x + i.m12 * w.y + i.m13 * w.z,
    y: i.m12 * w.x + i.m22 * w.y + i.m23 * w.z,
    z: i.m13 * w.x + i.m23 * w.y + i.m33 * w.z,
  }
  return 0.5 * b.mass() * (v.x * v.x + v.y * v.y + v.z * v.z) + 0.5 * (w.x * iw.x + w.y * iw.y + w.z * iw.z)
}

/** Runs the scene; returns the body's highest upward speed, final kinetic energy and height. */
const drive = (speed: number, absorb: boolean, seconds = 1, gravity = 0) => {
  const { world, body } = crashScene(speed, gravity)
  const absorber = new ImpactAbsorber(body, true)
  let maxVy = 0
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    if (absorb) absorber.capture(world, DT)
    world.step()
    if (absorb) absorber.apply(world)
    maxVy = Math.max(maxVy, body.linvel().y)
  }
  const result = { maxVy, kinetic: kinetic(body), y: body.translation().y, z: body.translation().z }
  world.free()
  return result
}

describe('impact absorber', () => {
  it('spends crash energy in the panels on a rock face hit at 9 m/s, still deflected up the face', () => {
    const rigid = drive(9, false)
    const absorbed = drive(9, true)
    expect(rigid.maxVy).toBeGreaterThan(1.5)
    // The corner hit only involves ~400 kg of effective mass: a tenth of the motion goes into the panels.
    expect(absorbed.kinetic).toBeLessThan(rigid.kinetic * 0.92)
    expect(absorbed.maxVy).toBeLessThan(rigid.maxVy)
    expect(absorbed.maxVy).toBeGreaterThan(0)
  })

  it('leaves a slow push alone: the body still rides up the face', () => {
    const rigid = drive(1, false, 2)
    const absorbed = drive(1, true, 2)
    expect(absorbed.y).toBeGreaterThan(0.6)
    expect(absorbed.y).toBeCloseTo(rigid.y, 1)
    expect(absorbed.kinetic).toBeGreaterThan(rigid.kinetic * 0.9)
  })

  it('keeps a body resting on the ground still', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    world.timestep = DT
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0), ground)
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.3, 0).setCanSleep(false))
    world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.3, 2.4).setDensity(300), body)
    const absorber = new ImpactAbsorber(body, true)
    for (let i = 0; i < 120; i++) {
      absorber.capture(world, DT)
      world.step()
      absorber.apply(world)
    }
    expect(body.translation().y).toBeCloseTo(0.3, 2)
    expect(Math.abs(body.linvel().y)).toBeLessThan(0.05)
    world.free()
  })
})

describe('impact absorber crash energy', () => {
  it('reports nothing for a slow push, more the harder the hit', () => {
    const energy = (speed: number): number => {
      const { world, body } = crashScene(speed)
      const absorber = new ImpactAbsorber(body, true)
      let sum = 0
      for (let i = 0; i < 60; i++) {
        absorber.capture(world, DT)
        world.step()
        absorber.apply(world)
        sum += absorber.crashEnergy
      }
      world.free()
      return sum
    }
    expect(energy(1)).toBe(0)
    const medium = energy(6)
    expect(medium).toBeGreaterThan(0)
    expect(energy(12)).toBeGreaterThan(medium * 2)
  })
})
