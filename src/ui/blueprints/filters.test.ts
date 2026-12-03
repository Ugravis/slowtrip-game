import { describe, expect, it } from 'vitest'
import { trailerTraits, vehicleTraits } from '@/game/blueprint'
import { TRAILER_IDS, TRAILERS } from '@/game/trailer'
import { VEHICLE_IDS, VEHICLES } from '@/game/vehicle'
import { buildFilterGroups, matches, sortItems, togglePill, type KindFilter, type Selection } from './filters'

const fleet = [
  ...VEHICLE_IDS.map((id) => ({ id: id as string, traits: vehicleTraits(VEHICLES[id]), length: 0 })),
  ...TRAILER_IDS.map((id) => ({ id: id as string, traits: trailerTraits(TRAILERS[id]), length: 0 })),
]
const groups = buildFilterGroups(fleet.map((v) => v.traits))
const pick = (selection: Selection, kind: KindFilter = 'all') => fleet.filter((v) => matches(groups, selection, kind, v.traits)).map((v) => v.id)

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
