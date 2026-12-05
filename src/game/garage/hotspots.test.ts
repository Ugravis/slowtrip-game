import { describe, expect, it } from 'vitest'
import { CAMPER_FITOUT, FITOUT_LAYOUTS } from '@/game/interior'
import { hotspotsOf } from './hotspots'

describe('showroom hotspots', () => {
  it('has a dot per doorway and per switch, outside the wall for the doors', () => {
    const dots = hotspotsOf(CAMPER_FITOUT)
    expect(dots.map((d) => `${d.kind}:${d.id}`)).toEqual(['door:side', 'door:rear', 'switch:hob', 'fixture:shower'])
    expect(dots[0]!.at.x).toBeGreaterThan(CAMPER_FITOUT.outer.right)
    expect(dots[1]!.at.z).toBeGreaterThan(CAMPER_FITOUT.outer.rear)
  })

  it('has none without a room, and a dot for the folding seats', () => {
    expect(hotspotsOf(undefined)).toEqual([])
    const lounge = FITOUT_LAYOUTS.van4x4!.find((l) => l.id === 'lounge')!
    expect(hotspotsOf(lounge.interior).map((d) => d.kind)).toContain('convert')
  })
})
