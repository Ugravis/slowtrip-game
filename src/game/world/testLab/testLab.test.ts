import { describe, expect, it } from 'vitest'
import { FLEET_SPAWN, PROD_SPAWN } from '@/game/vehicle'
import { buildBlockMesh } from './blocks'
import { buildTestLab, labHeightAt, stationAt } from './layout'
import { sampleRoute } from './mountainRoad'
import { woodRotation } from './natureStations'
import { LANE_START_Z } from './stationKit'

const layout = buildTestLab({ wheelBase: 2.9, track: 1.75, width: 1.9 })

describe('test lab layout', () => {
  it.each([
    ['test', FLEET_SPAWN],
    ['drawn', PROD_SPAWN],
  ])('keeps the whole %s parking zone flat and clear of the lanes', (_, { zone }) => {
    for (const sx of [-1, -0.5, 0, 0.5, 1])
      for (const sz of [-1, -0.5, 0, 0.5, 1]) {
        const x = zone.center.x + sx * zone.halfWidth
        const z = zone.center.z + sz * zone.halfLength
        expect(labHeightAt(layout, x, z), `${x}, ${z}`).toBe(0)
        expect(stationAt(layout, x, z), `${x}, ${z}`).toBeNull()
      }
    expect(zone.center.z - zone.halfLength).toBeGreaterThan(LANE_START_Z)
  })

  const deg = (rise: number, run: number) => Math.atan2(rise, run) * (180 / Math.PI)

  it('climbs the stepped ramp at the marked angle', () => {
    // First 10° flight: s from 0 to 8 on the lane at x = -90.
    const h1 = labHeightAt(layout, -90, LANE_START_Z - 1)
    const h2 = labHeightAt(layout, -90, LANE_START_Z - 7)
    expect(deg(h2 - h1, 6)).toBeCloseTo(10, 3)
  })

  it('steepens the continuous ramp with distance', () => {
    // Angle grows linearly to 45° over 60 m: 30° at s = 40 (lane x = -75).
    const h1 = labHeightAt(layout, -75, LANE_START_Z - 39.5)
    const h2 = labHeightAt(layout, -75, LANE_START_Z - 40.5)
    expect(deg(h2 - h1, 1)).toBeCloseTo(30, 0)
  })

  it('tilts the side slope by its hold angle across the lane', () => {
    // Lane x = -60, width 7, low edge on the left. Holds: 40° over s 92..112, 45° over s 120..140.
    for (const [s, angle] of [[102, 40], [130, 45]] as const) {
      const z = LANE_START_Z - s
      expect(deg(labHeightAt(layout, -58.5, z) - labHeightAt(layout, -62.5, z), 4)).toBeCloseTo(angle, 3)
    }
  })

  it('finds the station under a point', () => {
    expect(stationAt(layout, 0, 0)).toBeNull()
    expect(stationAt(layout, -90, LANE_START_Z - 20)?.id).toBe('ramp-stepped')
    expect(stationAt(layout, 45, LANE_START_Z - 100)?.id).toBe('forest')
    for (const st of layout.stations) expect(stationAt(layout, st.start.x, st.start.z)?.id).toBe(st.id)
  })

  it('lays a flat mountain road on the floor, clear of itself and of the other stations', () => {
    const { samples } = sampleRoute(-130, -40, 0)
    const half = layout.size / 2
    for (const { x, z } of samples) {
      expect(Math.abs(x)).toBeLessThan(half - 10)
      expect(Math.abs(z)).toBeLessThan(half - 10)
      expect(labHeightAt(layout, x, z)).toBe(0)
      expect(stationAt(layout, x, z)?.id).toBe('mountain-road')
    }
    // Two 7 m lanes: centers farther apart than 1.5 widths wherever the road folds back (hairpins).
    for (let i = 0; i < samples.length; i += 2)
      for (let j = i + 60; j < samples.length; j += 2)
        expect(Math.hypot(samples[i]!.x - samples[j]!.x, samples[i]!.z - samples[j]!.z)).toBeGreaterThan(10.5)
  })

  it('lays the winch park lanes clear of every other station, their bollards on the ground', () => {
    const park = layout.stations.filter((st) => st.id.startsWith('winch-'))
    expect(park).toHaveLength(6)
    for (const st of park) {
      const b = st.bounds
      for (const other of layout.stations) {
        if (other === st) continue
        const o = other.bounds
        const overlaps = b.minX < o.maxX && b.maxX > o.minX && b.minZ < o.maxZ && b.maxZ > o.minZ
        expect(overlaps, `${st.id} / ${other.id}`).toBe(false)
      }
    }
    for (const bl of layout.bollards) expect(bl.base.y).toBeCloseTo(labHeightAt(layout, bl.base.x, bl.base.z), 1)
  })

  it('anchors big boulders, stumps and trees, with unique ids', () => {
    const kinds = new Set(layout.anchors.map((a) => a.kind))
    expect([...kinds].sort()).toEqual(['bollard', 'rock', 'stump', 'tree'])
    expect(new Set(layout.anchors.map((a) => a.id)).size).toBe(layout.anchors.length)
  })

  it('keeps boulder and stump anchors apart: one per cluster', () => {
    const props = layout.anchors.filter((a) => a.kind !== 'bollard')
    for (let i = 0; i < props.length; i++)
      for (let j = i + 1; j < props.length; j++) {
        if (props[i]!.kind === 'tree' && props[j]!.kind === 'tree') continue
        const a = props[i]!.position
        const b = props[j]!.position
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(4)
      }
  })

  it('builds a trimesh-safe mesh', () => {
    const mesh = buildBlockMesh(layout.blocks)
    const n = mesh.positions.length / 3
    expect(mesh.indices.length % 3).toBe(0)
    expect(mesh.indices.reduce((m, i) => Math.max(m, i), 0)).toBeLessThan(n)
    for (const v of mesh.positions) expect(Number.isFinite(v)).toBe(true)
    for (let i = 1; i < mesh.positions.length; i += 3) expect(mesh.positions[i]!).toBeGreaterThanOrEqual(0)
  })

  it('is deterministic', () => {
    const again = buildTestLab({ wheelBase: 2.9, track: 1.75, width: 1.9 })
    expect(again.rocks.map((r) => r.center)).toEqual(layout.rocks.map((r) => r.center))
  })
})

describe('woodRotation', () => {
  it('lays a +Y cylinder along its yaw heading', () => {
    for (const yaw of [0, 0.7, Math.PI / 2, 2.5]) {
      const q = woodRotation({ center: { x: 0, y: 0, z: 0 }, yaw, upright: false, length: 1, radius: 0.1 })
      // Rotate +Y by q: v' = v + 2w(u×v) + 2u×(u×v), u = (x, y, z).
      const u = [q.x, q.y, q.z] as const
      const v = [0, 1, 0] as const
      const cross = (a: readonly number[], b: readonly number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
      const t = cross(u, v).map((c) => 2 * c)
      const r = v.map((c, i) => c + q.w * t[i]! + cross(u, t)[i]!)
      expect(r[0]).toBeCloseTo(-Math.sin(yaw))
      expect(r[1]).toBeCloseTo(0)
      expect(r[2]).toBeCloseTo(-Math.cos(yaw))
    }
  })
})
