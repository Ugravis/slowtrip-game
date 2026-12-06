import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildDrivelineLayout, DIFF_DROP, frameRails, type Box } from './drivelineLayout'
import { createFlatWorld, createSolid, run } from './testBench'
import { bodyBounds, VEHICLE_IDS, VEHICLES, type VehicleId } from './vehicleConfig'

beforeAll(async () => {
  await RAPIER.init()
})

/** Settled on flat ground: each axle's differential height in chassis space. */
const restingDiffs = (id: VehicleId): number[] => {
  const { spec, tuning } = VEHICLES[id]
  // Independent: the differentials hang from the frame, they stay put.
  if (spec.kind === 'independent') return spec.axles.map(() => spec.mountHeight - DIFF_DROP)
  const world = createFlatWorld()
  const sim = createSolid(world, 2, undefined, id)
  run(world, sim, tuning, 3)
  const c = sim.chassis.translation()
  return sim.axles.map((a) => a.translation().y - c.y)
}

const span = (b: Box, k: 0 | 1 | 2): [number, number] => {
  const c = [b.center.x, b.center.y, b.center.z][k]!
  return [c - b.size[k] / 2, c + b.size[k] / 2]
}

describe('engine placement', () => {
  // Articulated vehicles draw their engine and driveline themselves (see `ArticulatedRig`), not from this layout.
  const laidOut = VEHICLE_IDS.filter((id) => !(VEHICLES[id].spec.kind === 'independent' && VEHICLES[id].spec.articulation))

  it.each(laidOut)('%s: the engine fills its compartment, inside the body, ahead of any load bay', (id) => {
    const spec = VEHICLES[id].spec
    const { engine, sump, bay } = buildDrivelineLayout(spec)
    const { min, max } = bodyBounds(spec)
    for (const part of sump ? [engine, sump] : [engine]) {
      for (const k of [0, 1, 2] as const) {
        expect(span(part, k)[0]).toBeGreaterThanOrEqual(span(bay, k)[0] - 1e-9)
        expect(span(part, k)[1]).toBeLessThanOrEqual(span(bay, k)[1] + 1e-9)
      }
    }
    expect(span(bay, 0)[0]).toBeGreaterThanOrEqual(min.x)
    expect(span(bay, 0)[1]).toBeLessThanOrEqual(max.x)
    expect(span(bay, 2)[0]).toBeGreaterThanOrEqual(min.z)
    expect(span(bay, 1)[1]).toBeLessThanOrEqual(max.y)
    if (spec.cargo) expect(span(engine, 2)[1]).toBeLessThanOrEqual(spec.cargo.center.z - spec.cargo.halfExtents.z + 0.05)
  })

  // Tracks have no axles nor propshafts: hydraulic lines run to the track motors.
  const ladderFrames = laidOut.filter((id) => !VEHICLES[id].spec.roadLayout && VEHICLES[id].spec.kind !== 'tracked')

  it.each(ladderFrames)('%s at rest: the driveline clears the axles under it, the propshafts run within 12°', (id) => {
    const spec = VEHICLES[id].spec
    const diffs = restingDiffs(id)
    const layout = buildDrivelineLayout(spec)
    const boxes = [layout.engine, layout.sump, layout.gearbox, layout.transferCase].filter((b) => b !== null)
    spec.axles.forEach((axle, i) => {
      // Highest part of the axle: the differential where there is one, else the beam.
      const top =
        spec.kind === 'solidAxle'
          ? diffs[i]! + (axle.driven || spec.driveline.allWheelDrive ? spec.diffRadius : spec.housingHalfExtents.y)
          : spec.driveline.allWheelDrive || axle.driven
            ? diffs[i]! + 0.11
            : -Infinity
      for (const b of boxes) {
        const [from, to] = span(b, 2)
        if (axle.z < from || axle.z > to) continue
        expect(span(b, 1)[0] - top).toBeGreaterThan(0.04)
      }
    })
    // The engine sits in the frame, not hung under it: its sump reaches at most 0.3 m below the rails.
    expect(span(layout.sump ?? layout.engine, 1)[0]).toBeGreaterThanOrEqual(frameRails(spec).bottom - 0.3 - 1e-9)
    const from = layout.propFrom!
    spec.axles.forEach((axle, i) => {
      if (!layout.transferCase && !axle.driven) return
      const source = layout.propSource[i]!
      const a = source < 0 ? { y: from.y, z: from.z } : { y: diffs[source]!, z: spec.axles[source]!.z }
      const angle = Math.atan2(Math.abs(a.y - diffs[i]!), Math.abs(axle.z - a.z))
      expect((angle * 180) / Math.PI).toBeLessThan(12)
    })
  })
})
