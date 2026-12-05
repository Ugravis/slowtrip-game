import { describe, expect, it } from 'vitest'
import { CAMPER_FITOUT } from '@/game/interior'
import { hotspotsOf } from './hotspots'

describe('showroom hotspots', () => {
  it('has a dot per doorway and per switch, outside the wall for the doors', () => {
    const dots = hotspotsOf(CAMPER_FITOUT, null)
    expect(dots.map((d) => `${d.kind}:${d.id}`)).toEqual(['door:side', 'door:rear', 'switch:hob'])
    expect(dots[0]!.at.x).toBeGreaterThan(CAMPER_FITOUT.outer.right)
    expect(dots[1]!.at.z).toBeGreaterThan(CAMPER_FITOUT.outer.rear)
  })

  it('offers the lights to any body, with or without a room', () => {
    expect(hotspotsOf(undefined, { x: 0, y: 0.5, z: -2 })).toEqual([{ kind: 'lights', id: '', index: 0, at: { x: 0, y: 0.5, z: -2 } }])
    expect(hotspotsOf(undefined, null)).toEqual([])
  })
})
