import { describe, expect, it } from 'vitest'
import { FLEET_SPAWN, PROD_SPAWN } from '@/game/vehicle'
import { buildTestLab, labHeightAt, stationAt } from '@/game/world/testLab/layout'
import { SEASONS, advanceHour, createSky, formatHour, sampleSky } from './climate'
import { LAB_TREES, WORLD_TREES } from './trees'

describe('climate', () => {
  it('runs a whole day over one cycle', () => {
    expect(advanceHour(6, 600, 20)).toBeCloseTo(18)
    expect(advanceHour(23, 100, 20)).toBeCloseTo(1)
    expect(formatHour(9.5)).toBe('09:30')
    expect(formatHour(24)).toBe('00:00')
  })

  it.each(SEASONS)('has day at noon and night at midnight in %s', (season) => {
    const sky = createSky()
    expect(sampleSky(13, season, sky).sunDir.y).toBeGreaterThan(0)
    expect(sky.night).toBe(0)
    expect(sampleSky(0, season, sky).sunDir.y).toBeLessThan(0)
    expect(sky.night).toBe(1)
    expect(sky.lightDir.y).toBeGreaterThan(0)
  })

  it('colors the sun by hour and season', () => {
    const sky = createSky()
    const color = (hour: number, season: 'summer' | 'winter') => sampleSky(hour, season, sky).sunColor.getHexString()
    expect(color(13, 'summer')).not.toBe(color(20.5, 'summer'))
    expect(color(5.5, 'summer')).not.toBe(color(20.5, 'summer'))
    expect(color(13, 'summer')).not.toBe(color(13, 'winter'))
  })

  it('gives longer days in summer than in winter', () => {
    const sky = createSky()
    expect(sampleSky(19, 'summer', sky).sunDir.y).toBeGreaterThan(0)
    expect(sampleSky(19, 'winter', sky).sunDir.y).toBeLessThan(0)
  })
})

describe('trees', () => {
  it('stand on flat free ground in the test lab', () => {
    const layout = buildTestLab({ wheelBase: 2.9, track: 1.75, width: 1.9 })
    for (const { x, z } of LAB_TREES) {
      expect(labHeightAt(layout, x, z)).toBe(0)
      expect(stationAt(layout, x, z)).toBeNull()
      for (const { zone } of [FLEET_SPAWN, PROD_SPAWN])
        expect(Math.abs(x - zone.center.x) > zone.halfWidth || Math.abs(z - zone.center.z) > zone.halfLength).toBe(true)
    }
  })

  it('stay off the parking of the world map', () => {
    for (const { x } of WORLD_TREES) expect(Math.abs(x)).toBeGreaterThan(PROD_SPAWN.zone.halfWidth + 3)
  })
})
