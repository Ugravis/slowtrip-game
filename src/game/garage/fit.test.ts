import { describe, expect, it } from 'vitest'
import { FIFTH_WHEEL_STEP, accepts } from '@/game/trailer/hitch'
import { VEHICLES, VEHICLE_IDS } from '@/game/vehicle'
import { HITCH_OPTIONS, factoryFit, fitHitches, sameFit } from './fit'

describe('garage fit', () => {
  it('offers each vehicle its factory hitch, and nothing to a vehicle without one', () => {
    for (const id of VEHICLE_IDS) {
      const { spec } = VEHICLES[id]
      expect(HITCH_OPTIONS[id].rear).toContain(spec.hitch?.kind ?? null)
      expect(HITCH_OPTIONS[id].gooseneck).toBe(spec.gooseneck !== undefined)
      if (!spec.hitch) expect(HITCH_OPTIONS[id].rear).toEqual([null])
    }
  })

  it('rebuilds the factory hitches from the factory fit', () => {
    for (const id of VEHICLE_IDS) {
      const { spec } = VEHICLES[id]
      const h = fitHitches(spec, factoryFit(spec))
      expect(h.hitch).toEqual(spec.hitch)
      expect(h.gooseneck).toEqual(spec.gooseneck)
    }
  })

  it('sets a fifth wheel at its level on the same frame', () => {
    const tractor = VEHICLES.tractor.spec
    const high = fitHitches(tractor, { ...factoryFit(tractor), hitch: 'fifthHigh' }).hitch!
    expect(high.mount.y).toBeCloseTo(tractor.hitch!.mount.y + FIFTH_WHEEL_STEP)
    const heavy = VEHICLES.heavyTractor.spec
    const low = fitHitches(heavy, { ...factoryFit(heavy), hitch: 'fifthLow' }).hitch!
    expect(low.mount.y).toBeCloseTo(heavy.hitch!.mount.y - FIFTH_WHEEL_STEP)
    expect(accepts(low.kind, 'fifthLow')).toBe(true)
  })

  it('removes hitches, and compares colors case-blind', () => {
    const spec = VEHICLES.solidAxle.spec
    const bare = fitHitches(spec, { ...factoryFit(spec), hitch: null, gooseneck: false })
    expect(bare).toEqual({})
    const f = factoryFit(spec)
    expect(sameFit(f, { ...f, headColor: f.headColor.toUpperCase() })).toBe(true)
    expect(sameFit(f, { ...f, tailColor: '#000000' })).toBe(false)
  })
})
