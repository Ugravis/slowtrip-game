import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { DT, G, createIndependent, createRockWorld, createSolid, run } from './testBench'
import type { VehicleSim } from './types'
import { VEHICLES, type VehicleId } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

interface Harshness {
  /** Share of wheel-steps without ground contact. */
  lift: number
  /** Share of steps the body falls at more than half a g. */
  float: number
  /** Peak vertical acceleration of the body, in m/s². */
  peak: number
}

/** Crosses the rock garden at about `speed` (m/s) and samples the body over the rocks only. */
const cross = (id: VehicleId, make: (w: RAPIER.World) => VehicleSim, height: number, speed: number): Harshness => {
  const world = createRockWorld(height)
  const sim = make(world)
  const { tuning } = VEHICLES[id]
  run(world, sim, tuning, 2)
  const input = { throttle: 0.4, steer: 0, handbrake: false }
  let n = 0
  let lift = 0
  let float = 0
  let peak = 0
  let vy = sim.chassis.linvel().y
  run(world, sim, tuning, 14, input, () => {
    input.throttle = Math.min(1, Math.max(0, 0.3 + (speed - sim.forwardSpeed()) * 0.4))
    const v = sim.chassis.linvel().y
    const a = (v - vy) / DT
    vy = v
    const z = sim.chassis.translation().z
    if (z > -8 || z < -75) return
    lift += sim.wheelStates.filter((s) => !s.inContact).length / sim.wheelStates.length
    if (a < -0.5 * G) float++
    peak = Math.max(peak, Math.abs(a))
    n++
  })
  world.free()
  return { lift: lift / n, float: float / n, peak }
}

// A light vehicle on rocks used to ride like a thrown RC car: its axles hopped off every rock and
// the body kept falling between them.
describe('rock garden', () => {
  it('solid axle 4x4 keeps its wheels down at 6 m/s over 12 cm rocks', () => {
    const r = cross('solidAxle', (w) => createSolid(w), 0.12, 6)
    expect(r.lift).toBeLessThan(0.04)
    expect(r.float).toBeLessThan(0.03)
    expect(r.peak).toBeLessThan(10)
  })

  // A hub reaching full bump was stopped dead in one step: a 3 g jolt on every tall rock.
  it('independent 4x4 takes 20 cm rocks at 3 m/s without bump stop jolts', () => {
    const r = cross('independent', (w) => createIndependent(w), 0.2, 3)
    expect(r.peak).toBeLessThan(18)
  })
})
