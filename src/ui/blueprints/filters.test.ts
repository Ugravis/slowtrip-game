import { describe, expect, it } from 'vitest'
import { trailerTraits, vehicleTraits } from '@/game/blueprint'
import { TRAILER_IDS, TRAILERS } from '@/game/trailer'
import { VEHICLE_IDS, VEHICLES } from '@/game/vehicle'
import { buildFilterGroups, dropPill, matches, sortItems, togglePill, type KindFilter, type MatchMode, type Selection } from './filters'

const fleet = [
  ...VEHICLE_IDS.map((id) => ({ id: id as string, traits: vehicleTraits(VEHICLES[id]), length: 0 })),
  ...TRAILER_IDS.map((id) => ({ id: id as string, traits: trailerTraits(TRAILERS[id]), length: 0 })),
]
const groups = buildFilterGroups(fleet.map((v) => v.traits))
const pick = (selection: Selection, kind: KindFilter = 'all', exclude: Selection = {}, mode: MatchMode = 'any') =>
  fleet.filter((v) => matches(groups, selection, exclude, mode, kind, v.traits)).map((v) => v.id)

describe('blueprint filters', () => {
  it('keeps everything with nothing selected, one kind with its pill', () => {
    expect(pick({})).toHaveLength(VEHICLE_IDS.length + TRAILER_IDS.length)
    expect(pick({}, 'trailer')).toEqual(TRAILER_IDS)
  })

  it('cumulative: adds up pills within a group, narrows down across groups', () => {
    expect(pick({ category: ['car', 'van'] })).toEqual(['gt3', 'sedan', 'van', 'van4x4'])
    expect(pick({ category: ['car', 'van'], suspension: ['solidAxle'] })).toEqual(['van4x4'])
  })

  it('a vehicle pill hides the trailers, a trailer pill the vehicles', () => {
    expect(pick({ category: ['car'] })).toEqual(['gt3', 'sedan'])
    expect(pick({ use: ['liquid'] })).toEqual(['highSemi'])
  })

  it('sorts tracks and articulated frames apart, uses across both kinds', () => {
    expect(pick({ category: ['articulated'] })).toEqual(['loader'])
    expect(pick({ category: ['tracked'] })).not.toContain('loader')
    expect(pick({ category: ['truck'] }).some((id) => pick({ category: ['tracked'] }).includes(id))).toBe(false)
    expect(pick({ use: ['military'] }).sort()).toEqual(['fastTracked', 'military'])
    expect(pick({ suspension: ['none'] })).toEqual(expect.arrayContaining(['crawler', 'excavator']))
  })

  it('one pill for five axles and more, vehicles and trailers alike', () => {
    const axles = groups.find((g) => g.id === 'axles')!
    expect(axles.options.at(-1)!.id).toBe('5+')
    expect(pick({ axles: ['5+'] })).toContain('military')
    expect(pick({ axles: ['1'] }).length).toBeGreaterThan(0)
  })

  it('excluded pills hide what passes them', () => {
    const tracked = pick({ category: ['tracked'] })
    expect(pick({}, 'vehicle', { category: ['tracked'] }).some((id) => tracked.includes(id))).toBe(false)
    expect(pick({ category: ['tracked'] }, 'all', { use: ['military'] })).not.toContain('fastTracked')
  })

  it('all: every pressed pill, none when they rule each other out', () => {
    expect(pick({ category: ['tracked'], use: ['military'] }, 'all', {}, 'all')).toEqual(['fastTracked'])
    expect(pick({ equipment: ['rams', 'beacons'] }, 'all', {}, 'all').sort()).toEqual(['carrier', 'loader'])
    expect(pick({ category: ['car', 'van'] }, 'all', {}, 'all')).toEqual([])
  })

  it('drops a pill from a selection', () => {
    expect(dropPill({ category: ['car', 'van'] }, 'category', 'car')).toEqual({ category: ['van'] })
  })

  it('single picks unless cumulative', () => {
    const one = togglePill({}, 'category', 'car', false)
    expect(togglePill(one, 'suspension', 'solidAxle', false)).toEqual({ suspension: ['solidAxle'] })
    expect(togglePill(one, 'suspension', 'solidAxle', true)).toEqual({ category: ['car'], suspension: ['solidAxle'] })
    expect(togglePill(one, 'category', 'car', false)).toEqual({})
  })

  it('sorts both ways', () => {
    const list = fleet.slice(0, 3)
    expect(sortItems(list, 'fleet', 'desc').map((v) => v.id)).toEqual(['independent', 'sedan', 'gt3'])
    const masses = sortItems(fleet, 'mass', 'desc').map((v) => v.traits.totalMass)
    expect(masses).toEqual([...masses].sort((a, b) => b - a))
  })

  it('only offers options some item has', () => {
    for (const g of groups) for (const o of g.options) expect(fleet.some((v) => o.test(v.traits))).toBe(true)
  })
})
