import { describe, expect, it } from 'vitest'
import { FLEET_SPAWN, PROD_SPAWN, buildSpawnLayout, footprint, spawnSlot } from './spawnLayout'
import { DEV_IDS, PROD_IDS, VEHICLES, totalMass, type VehicleId } from './vehicleConfig'

describe('spawn layout', () => {
  const isTracked = (id: VehicleId): boolean => VEHICLES[id].spec.kind === 'tracked'
  const rows = [FLEET_SPAWN.slots.filter((s) => !isTracked(s.id)), FLEET_SPAWN.slots.filter((s) => isTracked(s.id))]

  it('lists the wheeled vehicles before the tracked ones, the order Tab cycles through', () => {
    const firstTracked = DEV_IDS.findIndex(isTracked)
    expect(firstTracked).toBeGreaterThan(0)
    expect(DEV_IDS.slice(firstTracked).every(isTracked)).toBe(true)
    expect(FLEET_SPAWN.slots.map((s) => s.id)).toEqual(DEV_IDS)
  })

  it('parks each row side by side, every vehicle inside its own slot', () => {
    const { slotWidth, slotLength } = FLEET_SPAWN
    for (const row of rows) {
      row.forEach((s, i) => {
        const p = footprint(VEHICLES[s.id].spec)
        expect(p.halfWidth).toBeLessThan(slotWidth / 2)
        expect(s.chassis.z + p.minZ).toBeGreaterThan(s.center.z - slotLength / 2)
        expect(s.chassis.z + p.maxZ).toBeLessThan(s.center.z + slotLength / 2)
        if (i > 0) expect(s.center.x - row[i - 1]!.center.x).toBeCloseTo(slotWidth)
        expect(s.center.z).toBe(row[0]!.center.z)
      })
    }
    expect(rows[0]![0]!.center.z).toBe(0)
  })

  it('parks the tracked vehicles on their own row, behind the trailers', () => {
    const { slotLength, trailerSlots, trailerSlotLength } = FLEET_SPAWN
    const trailerBack = Math.max(...trailerSlots.map((t) => t.center.z)) + trailerSlotLength / 2
    expect(rows[1]!.length).toBeGreaterThan(0)
    for (const s of rows[1]!) expect(s.center.z - slotLength / 2).toBeGreaterThan(trailerBack)
  })

  it('parks each row from the lightest, leftmost, to the heaviest', () => {
    for (const row of rows) {
      const masses = [...row].sort((a, b) => a.center.x - b.center.x).map((s) => totalMass(VEHICLES[s.id].spec))
      for (let i = 1; i < masses.length; i++) expect(masses[i]).toBeGreaterThanOrEqual(masses[i - 1]!)
    }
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

  it('parks the drawn vehicles in their own zone, beside the test ones and clear of them', () => {
    expect(PROD_SPAWN.slots.map((s) => s.id)).toEqual(PROD_IDS)
    expect(PROD_SPAWN.zone.center.x + PROD_SPAWN.zone.halfWidth).toBeLessThan(FLEET_SPAWN.zone.center.x - FLEET_SPAWN.zone.halfWidth)
    for (const s of PROD_SPAWN.slots) {
      expect(spawnSlot(s.id)).toBe(s)
      expect(Math.abs(s.center.x - PROD_SPAWN.zone.center.x) + PROD_SPAWN.slotWidth / 2).toBeLessThan(PROD_SPAWN.zone.halfWidth)
    }
    // Standing on the spawn point once its origin is taken back off: the world holds only them.
    expect(PROD_SPAWN.zone.center.x - PROD_SPAWN.origin.x).toBeCloseTo(0)
  })
})
