import { describe, expect, it } from 'vitest'
import { FLEET_SPAWN, buildSpawnLayout, footprint } from './spawnLayout'
import { VEHICLES, VEHICLE_IDS, totalMass } from './vehicleConfig'

describe('spawn layout', () => {
  it('parks every vehicle side by side, each inside its own slot', () => {
    const { slots, slotWidth, slotLength } = FLEET_SPAWN
    expect(slots.map((s) => s.id)).toEqual(VEHICLE_IDS)
    slots.forEach((s, i) => {
      const p = footprint(VEHICLES[s.id].spec)
      expect(p.halfWidth).toBeLessThan(slotWidth / 2)
      expect(s.chassis.z + p.minZ).toBeGreaterThan(s.center.z - slotLength / 2)
      expect(s.chassis.z + p.maxZ).toBeLessThan(s.center.z + slotLength / 2)
      if (i > 0) expect(s.center.x - slots[i - 1]!.center.x).toBeCloseTo(slotWidth)
      expect(s.center.z).toBe(0)
    })
  })

  it('parks the fleet from the lightest, leftmost, to the heaviest', () => {
    const masses = [...FLEET_SPAWN.slots].sort((a, b) => a.center.x - b.center.x).map((s) => totalMass(VEHICLES[s.id].spec))
    for (let i = 1; i < masses.length; i++) expect(masses[i]).toBeGreaterThanOrEqual(masses[i - 1]!)
  })

  it('sizes the slots on the largest vehicle and the zone on the fleet', () => {
    const one = buildSpawnLayout(['independent'])
    const all = buildSpawnLayout()
    expect(all.slotLength).toBeGreaterThan(one.slotLength)
    expect(all.zone.halfWidth).toBeGreaterThan(one.zone.halfWidth)
    // Zone holds every slot.
    const { zone, slots, slotWidth, slotLength } = all
    for (const s of slots) {
      expect(Math.abs(s.center.x - zone.center.x) + slotWidth / 2).toBeLessThan(zone.halfWidth)
      expect(Math.abs(s.center.z - zone.center.z) + slotLength / 2).toBeLessThan(zone.halfLength)
    }
  })

  it('puts the silhouette in front of the vehicles (-Z), inside the zone', () => {
    const { silhouette, slotLength, zone } = FLEET_SPAWN
    expect(silhouette.z).toBeLessThan(-slotLength / 2)
    expect(Math.abs(silhouette.z - zone.center.z)).toBeLessThan(zone.halfLength)
  })
})
