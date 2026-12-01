import { describe, expect, it } from 'vitest'
import { buildBlockMesh, labHeightAt, stationAt } from '../testLab'
import { LANE_START_Z } from '../testLab/stationKit'
import { LAB_START, LAB_TRACK_LENGTH, buildLab, effectivePitch, placeObstacles } from './buildLab'
import { DEFAULT_LAB_CONFIG, LAB_KIND_DEFAULTS, LAB_OBSTACLE_KINDS, LAB_SIDES, clampLabConfig, type LabConfig } from './labConfig'

const LEAD = 1
const config = (patch: Partial<LabConfig>): LabConfig => ({ ...DEFAULT_LAB_CONFIG, ...patch })
/** Surface height at lane coordinates: `s` down the track, `t` to the right. */
const heightAt = (c: LabConfig, s: number, t = 0) => labHeightAt(buildLab(c), t, LANE_START_Z - s)

describe('lab track', () => {
  it('fills the whole track with steps, flat floor in between', () => {
    const c = config({ kind: 'step', height: 0.3, length: 2, pitch: 10 })
    const obstacles = placeObstacles(c, LEAD, LAB_TRACK_LENGTH - 10)
    expect(obstacles).toHaveLength(19)
    expect(obstacles.at(-1)!.s + 2).toBeLessThanOrEqual(LAB_TRACK_LENGTH - 10)
    for (const k of [0, 1, 18]) {
      expect(heightAt(c, LEAD + k * 10 + 1, -1)).toBeCloseTo(0.3)
      expect(heightAt(c, LEAD + k * 10 + 5, 1)).toBe(0)
    }
    expect(heightAt(c, LEAD - 1)).toBe(0)
  })

  it('spreads obstacles out by the growth after each one', () => {
    const starts = placeObstacles(config({ pitch: 10, growth: 1 }), 20, LAB_TRACK_LENGTH).map((o) => o.s)
    expect(starts.slice(0, 4)).toEqual([20, 30, 41, 53])
  })

  it('grows obstacles by the size growth after each one, up to the cap, keeping them apart', () => {
    const c = config({ kind: 'log', height: 0.2, pitch: 0.5, sizeGrowth: 0.1 })
    const obstacles = placeObstacles(c, LEAD, LAB_TRACK_LENGTH - 10)
    expect(obstacles.slice(0, 3).map((o) => o.h)).toEqual([0.2, 0.30000000000000004, 0.4])
    expect(obstacles.at(-1)!.h).toBe(2)
    // A log is as long as it is tall: each one starts past the previous one.
    for (let k = 1; k < obstacles.length; k++) expect(obstacles[k]!.s - obstacles[k - 1]!.s).toBeGreaterThanOrEqual(obstacles[k - 1]!.h - 1e-9)
    expect(heightAt(c, obstacles[2]!.s + 0.2)).toBeCloseTo(0.4, 2)
  })

  it('puts one-sided obstacles under one half of the lane, alternating when asked', () => {
    const left = config({ kind: 'bump', height: 0.2, length: 3, pitch: 5, side: 'left' })
    expect(heightAt(left, LEAD + 1.5, -1)).toBeCloseTo(0.2)
    expect(heightAt(left, LEAD + 1.5, 1)).toBe(0)
    const alt = config({ kind: 'bump', height: 0.2, length: 3, pitch: 5, side: 'alternate' })
    expect(heightAt(alt, LEAD + 1.5, -1)).toBeCloseTo(0.2)
    expect(heightAt(alt, LEAD + 1.5, 1)).toBe(0)
    expect(heightAt(alt, LEAD + 6.5, -1)).toBe(0)
    expect(heightAt(alt, LEAD + 6.5, 1)).toBeCloseTo(0.2)
  })

  it('peaks logs, waves and moguls at their height', () => {
    expect(heightAt(config({ kind: 'log', height: 0.4 }), LEAD + 0.2)).toBeCloseTo(0.4, 2)
    expect(heightAt(config({ kind: 'wave', height: 0.1, length: 1, pitch: 1 }), LEAD + 0.5)).toBeCloseTo(0.1)
    // A continuous washboard: the next wave starts where the last one ends.
    expect(heightAt(config({ kind: 'wave', height: 0.1, length: 1, pitch: 1 }), LEAD + 1.5)).toBeCloseTo(0.1)
    expect(heightAt(config({ kind: 'mogul', height: 0.4, length: 3, side: 'both' }), LEAD + 1.5, 0)).toBeCloseTo(0.4)
  })

  it('climbs a ramp at the angle its rise and slope length give', () => {
    const c = config({ kind: 'ramp', height: 1, length: 4 })
    const rise = heightAt(c, LEAD + 3) - heightAt(c, LEAD + 1)
    expect(rise / 2).toBeCloseTo(1 / 4)
  })

  it('raises a pitch too short for the obstacle so obstacles never overlap', () => {
    expect(effectivePitch(config({ kind: 'ramp', height: 1, length: 6, pitch: 5 }))).toBeCloseTo(2 * 6 + 3)
    expect(effectivePitch(config({ pitch: 15 }))).toBe(15)
  })

  it('digs ditches and trenches in a deck, on the chosen half only', () => {
    // The deck rises from the start line at 12°, then a 2 m landing before the first dip.
    const first = (deck: number) => deck / Math.tan((12 * Math.PI) / 180) + 2
    const ditch = config({ kind: 'ditch', height: 0.5, length: 3, pitch: 10, side: 'right' })
    const d = first(0.6)
    expect(heightAt(ditch, d - 1, 2)).toBeCloseTo(0.6)
    expect(heightAt(ditch, d + 1.5, 2)).toBeCloseTo(0.1)
    expect(heightAt(ditch, d + 1.5, -2)).toBeCloseTo(0.6)
    expect(heightAt(ditch, d + 10 + 1.5, 2)).toBeCloseTo(0.1)
    const trench = config({ kind: 'trench', height: 0.4, length: 0.8, pitch: 10 })
    const t = first(0.5)
    expect(heightAt(trench, t + 0.1)).toBeCloseTo(0.1)
    expect(heightAt(trench, t + 0.7)).toBeCloseTo(0.1)
    expect(heightAt(trench, t + 0.9)).toBeCloseTo(0.5)
  })

  it('piles rocks inside the lane, the big ones winch anchors', () => {
    const layout = buildLab(config({ kind: 'rock', height: 0.4, length: 2, pitch: 5 }))
    expect(layout.rocks.length).toBeGreaterThan(70)
    for (const r of layout.rocks) expect(Math.abs(r.center.x)).toBeLessThan(3.5)
    expect(buildLab(config({ kind: 'rock', height: 1.5, length: 4, pitch: 5 })).anchors.length).toBeGreaterThan(10)
  })

  it('walls the map in on all four sides', () => {
    const layout = buildLab(DEFAULT_LAB_CONFIG)
    const { minX, maxX, minZ, maxZ } = layout.floor!
    const inside = 1.2
    expect(labHeightAt(layout, minX + inside, (minZ + maxZ) / 2)).toBeCloseTo(0.6)
    expect(labHeightAt(layout, maxX - inside, (minZ + maxZ) / 2)).toBeCloseTo(0.6)
    expect(labHeightAt(layout, 0, minZ + inside)).toBeCloseTo(0.6)
    expect(labHeightAt(layout, 0, maxZ - inside)).toBeCloseTo(0.6)
    expect(maxZ).toBeGreaterThan(LAB_START.z + 10)
  })

  it('builds every obstacle and side into a valid mesh, starting before the track', () => {
    for (const kind of LAB_OBSTACLE_KINDS)
      for (const side of LAB_SIDES) {
        const layout = buildLab(config({ kind, side, ...LAB_KIND_DEFAULTS[kind] }))
        expect(labHeightAt(layout, LAB_START.x, LAB_START.z), `${kind} ${side}`).toBe(0)
        expect(stationAt(layout, LAB_START.x, LAB_START.z)?.id).toBe('lab')
        expect(buildBlockMesh(layout.blocks).indices.length).toBeGreaterThan(0)
      }
  })

  it('clamps values out of range', () => {
    const c = clampLabConfig(config({ height: 10, growth: 9, sizeGrowth: 1, pitch: -1 }))
    expect(c.height).toBe(1.5)
    expect(c.growth).toBe(5)
    expect(c.sizeGrowth).toBe(0.1)
    expect(c.pitch).toBe(0.5)
  })
})
