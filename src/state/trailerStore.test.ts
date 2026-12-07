import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { hitchPoint } from '@/game/trailer'
import { createTrailer } from '@/game/trailer/trailerBench'
import { VEHICLES, type VehicleUnitId } from '@/game/vehicle'
import { attitudeOf, headingOf, toWorld } from '@/game/vehicle/attitude'
import { DT, createFlatWorld, createSolid } from '@/game/vehicle/testBench'
import { resetCoupled, trailerOf, trailers } from './trailerStore'

beforeAll(async () => {
  await RAPIER.init()
})

describe('trailer store', () => {
  it('puts a coupled trailer back upright behind its vehicle, still coupled (R)', () => {
    const world = createFlatWorld()
    const v = createSolid(world, 1.8, undefined, 'van4x4')
    const t = createTrailer<VehicleUnitId>(world, 'utility', 0, 3, 40)
    const hitch = hitchPoint(VEHICLES.van4x4.spec.hitch!, 'hook', { x: 0, y: 0, z: 0 })
    const step = (): void => {
      v.step({ throttle: 0, steer: 0, handbrake: true }, VEHICLES.van4x4.tuning, DT)
      t.step(0, true, DT, false)
      world.step()
      v.afterStep()
      t.sim.afterStep()
    }
    for (let i = 0; i < 120; i++) step()
    const h = toWorld(v.chassis.translation(), v.chassis.rotation(), hitch)
    t.sim.resetPose({ x: h.x, y: h.y + 0.4, z: h.z + 3.3 }, 0)
    for (let i = 0; i < 120; i++) step()
    t.couple({ id: 'van4x4:1', chassis: v.chassis, hitch })
    trailers['utility:1'] = t
    try {
      // The vehicle put back on its wheels elsewhere, turned: as R does, then the trailer follows.
      v.resetPose({ x: 10, y: 2, z: -5 }, 1)
      resetCoupled('van4x4:1')
      expect(trailerOf('van4x4:1')).toBe('utility:1')
      for (let i = 0; i < 240; i++) step()
      expect(Math.abs(attitudeOf(t.chassis.rotation()).roll)).toBeLessThan(0.05)
      expect(Math.abs(headingOf(t.chassis.rotation()) - 1)).toBeLessThan(0.05)
      const k = t.couplerPoint()
      const w = toWorld(v.chassis.translation(), v.chassis.rotation(), hitch)
      expect(Math.hypot(k.x - w.x, k.y - w.y, k.z - w.z)).toBeLessThan(0.02)
    } finally {
      trailers['utility:1'] = null
    }
  })
})
