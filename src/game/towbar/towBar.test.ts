import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICLES, bodyBounds, headingOf, type DriveInput, type VehicleId } from '@/game/vehicle'
import { DT, IDLE, createFlatWorld, createIndependent } from '@/game/vehicle/testBench'
import { rotateByQuat } from '@/game/core/math'
import { BAR_MAX, BAR_MIN, barFits, barSteer, barStops, createBarJoint, createBarStops, foldLimits, toChassis, type BarLayout } from './towBar'

beforeAll(async () => {
  await RAPIER.init()
})

describe('bar reach', () => {
  const eye = { x: 0, y: 0, z: -2 }
  it('fits ahead of the front eye within its reach', () => {
    expect(barFits(eye, 'front', { x: 0, y: 0.1, z: -3.5 })).toBe(true)
    expect(barFits(eye, 'front', { x: 0, y: 0, z: -2 - BAR_MIN / 2 })).toBe(false)
    expect(barFits(eye, 'front', { x: 0, y: 0, z: -2 - BAR_MAX - 0.1 })).toBe(false)
  })
  it('never behind the face, too steep or too far off the axis', () => {
    expect(barFits(eye, 'rear', { x: 0, y: 0, z: -3.5 })).toBe(false)
    expect(barFits(eye, 'front', { x: 0, y: 1.2, z: -3.5 })).toBe(false)
    expect(barFits(eye, 'front', { x: 1.2, y: 0, z: -3.5 })).toBe(false)
  })
})

describe('bar steering', () => {
  it('trails the front wheels along the front axle motion, straight when backing up', () => {
    expect(barSteer({ x: 0.5, y: 0, z: -5 }, 0.6, 0)).toBeGreaterThan(0)
    expect(barSteer({ x: -0.5, y: 0, z: -5 }, 0.6, 0)).toBeLessThan(0)
    expect(barSteer({ x: 0.01, y: 0, z: 0.01 }, 0.6, 0.3)).toBe(0.3)
    expect(barSteer({ x: 0.5, y: 0, z: 5 }, 0.6, 0.3)).toBe(0)
  })
})

/**
 * A 4x4 facing north at the origin, a sedan `gap` meters behind it, facing north too, its front eye on a
 * bar to the 4x4's rear eye. Steps both for `seconds`, the 4x4 on `drive`, nobody in the sedan but the
 * bar steering. Returns how far each moved along Z (+ = south), the sedan's heading change and the eye
 * to eye distance's widest change.
 */
const towOnBar = (towedId: VehicleId, gap: number, seconds: number, drive: DriveInput, arms = true) => {
  const world = createFlatWorld()
  const tractor = createIndependent(world, 1.2, undefined, 'independent')
  const towed = createIndependent(world, 1.2, undefined, towedId)
  const rear = VEHICLES.independent.spec.towPoints.find((t) => t.label === 'rear')!.mount
  const front = VEHICLES[towedId].spec.towPoints.find((t) => t.label === 'front')!.mount
  const frontAxle = VEHICLES[towedId].spec.axles[0]!.z
  const maxSteer = VEHICLES[towedId].tuning.maxSteer
  tractor.resetPose({ x: 0, y: 1.4, z: 0 }, 0)
  towed.resetPose({ x: 0, y: 1.4, z: rear.z + gap - front.z }, 0)
  const step = (n: number, onStep?: () => void) => {
    for (let i = 0; i < n; i++) {
      onStep?.()
      world.step()
      tractor.afterStep()
      towed.afterStep()
    }
  }
  const towedIn: DriveInput = { ...IDLE }
  step(60, () => {
    tractor.step(IDLE, VEHICLES.independent.tuning, DT)
    towed.step(towedIn, VEHICLES[towedId].tuning, DT)
  })
  // The apex: the tractor's rear eye, in the sedan's space.
  const eyeWorld = { x: 0, y: 0, z: 0 }
  const eyeAt = () => {
    rotateByQuat(tractor.chassis.rotation(), rear, eyeWorld)
    const p = tractor.chassis.translation()
    eyeWorld.x += p.x
    eyeWorld.y += p.y
    eyeWorld.z += p.z
    return eyeWorld
  }
  const apex = toChassis(eyeAt(), towed.chassis.translation(), towed.chassis.rotation(), { x: 0, y: 0, z: 0 })
  expect(barFits(front, 'front', apex), 'in reach').toBe(true)
  createBarJoint(world, RAPIER, towed.chassis, apex, tractor.chassis, rear)
  if (arms) {
    const b = bodyBounds(VEHICLES.independent.spec)
    const layout: BarLayout = { eye: front, apex, tractorEye: rear, footprint: { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z }, axisX: { x: 1, z: 0 }, axisZ: { x: 0, z: 1 } }
    createBarStops(world, RAPIER, towed.chassis, tractor.chassis, barStops(layout, 1, bodyBounds(VEHICLES[towedId].spec).max.x))
  }
  const length = Math.hypot(apex.x - front.x, apex.z - front.z)
  const p0 = tractor.chassis.translation().z
  const t0 = towed.chassis.translation().z
  const h0 = headingOf(towed.chassis.rotation())
  const local = { x: 0, y: 0, z: 0 }
  let stretch = 0
  let fold = 0
  step(Math.round(seconds / DT), () => {
    const rot = towed.chassis.rotation()
    const p = towed.chassis.translation()
    rotateByQuat(rot, { x: 0, y: 0, z: frontAxle }, local)
    const v = towed.chassis.velocityAtPoint({ x: p.x + local.x, y: p.y + local.y, z: p.z + local.z })
    toChassis({ x: v.x + p.x, y: v.y + p.y, z: v.z + p.z }, p, rot, local)
    towedIn.steer = barSteer(local, maxSteer, towedIn.steer)
    tractor.step(drive, VEHICLES.independent.tuning, DT)
    towed.step(towedIn, VEHICLES[towedId].tuning, DT)
    const at = toChassis(eyeAt(), towed.chassis.translation(), towed.chassis.rotation(), local)
    stretch = Math.max(stretch, Math.abs(Math.hypot(at.x - front.x, at.z - front.z) - length))
    const rel = headingOf(tractor.chassis.rotation()) - headingOf(towed.chassis.rotation())
    fold = Math.max(fold, Math.abs(Math.atan2(Math.sin(rel), Math.cos(rel))))
  })
  const out = {
    tractor: tractor.chassis.translation().z - p0,
    towed: towed.chassis.translation().z - t0,
    turn: headingOf(towed.chassis.rotation()) - h0,
    stretch,
    fold,
  }
  world.free()
  return out
}

describe('towing on the bar', () => {
  it('pulls a free sedan along, the bar holding its length', () => {
    const r = towOnBar('sedan', 1.6, 8, { ...IDLE, throttle: 1 })
    expect(r.tractor, '4x4 drove north').toBeLessThan(-10)
    expect(r.towed - r.tractor).toBeLessThan(0.3)
    expect(Math.abs(r.turn), 'straight behind').toBeLessThan(0.1)
    expect(r.stretch).toBeLessThan(0.1)
  })

  it('pushes it back a few meters when backing up', () => {
    const r = towOnBar('sedan', 1.6, 3, { ...IDLE, throttle: -0.4 })
    expect(r.tractor, '4x4 backed south').toBeGreaterThan(1.5)
    expect(r.towed - r.tractor).toBeGreaterThan(-0.3)
    expect(Math.abs(r.turn), 'no jackknife').toBeLessThan(0.3)
  })

  it('follows through a turn', () => {
    const r = towOnBar('sedan', 1.6, 10, { ...IDLE, throttle: 0.6, steer: 0.6 })
    expect(Math.abs(r.turn), 'sedan turned with it').toBeGreaterThan(0.5)
    expect(r.stretch).toBeLessThan(0.15)
  })
})

describe('bar against the bodies', () => {
  it('stops the tractor folding over the bar at full lock', () => {
    const free = towOnBar('sedan', 1.6, 8, { ...IDLE, throttle: -0.5, steer: 1 }, false)
    const held = towOnBar('sedan', 1.6, 8, { ...IDLE, throttle: -0.5, steer: 1 })
    const other = towOnBar('sedan', 1.6, 8, { ...IDLE, throttle: -0.5, steer: -1 })
    const b = bodyBounds(VEHICLES.independent.spec)
    const front = VEHICLES.sedan.spec.towPoints.find((t) => t.label === 'front')!.mount
    const rear = VEHICLES.independent.spec.towPoints.find((t) => t.label === 'rear')!.mount
    const [limit, back] = foldLimits({
      eye: front,
      apex: { x: 0, y: front.y, z: front.z - 1.6 },
      tractorEye: rear,
      footprint: { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z },
      axisX: { x: 1, z: 0 },
      axisZ: { x: 0, z: 1 },
    })
    expect(limit!).toBeGreaterThan(0.9)
    expect(limit!).toBeLessThan(1.45)
    expect(free.fold, 'folds past it unstopped').toBeGreaterThan(limit! + 0.1)
    // Stopped before the arm meets the body, the margin taking up the ropes' give.
    expect(held.fold).toBeLessThan(limit! + (8 * Math.PI) / 180)
    expect(back).toBeCloseTo(-limit!)
    expect(other.fold, 'held the other way too').toBeLessThan(limit! + (8 * Math.PI) / 180)
  })
})
