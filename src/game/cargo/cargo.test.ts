import { describe, expect, it } from 'vitest'
import { VEHICLES } from '@/game/vehicle'
import { CargoHold } from './cargoHold'
import { CargoSite } from './cargoSite'
import { GOODS } from './goods'

const truckBay = VEHICLES.truck.spec.cargo!

describe('CargoHold', () => {
  it('holds nothing without a bay', () => {
    const hold = new CargoHold(undefined)
    expect(hold.room('food')).toBe(0)
    expect(hold.load('food', 3)).toBe(0)
    expect(hold.version).toBe(0)
  })

  it('stops at the mass rating', () => {
    const hold = new CargoHold({ ...truckBay, maxMass: 100, maxVolume: 10 })
    expect(hold.load('gas', 10)).toBe(3)
    expect(hold.mass).toBe(3 * GOODS.gas.mass)
    expect(hold.room('gas')).toBe(0)
  })

  it('stops at the volume rating', () => {
    const hold = new CargoHold({ ...truckBay, maxMass: 10_000, maxVolume: 1 })
    expect(hold.load('firewood', 50)).toBe(10)
    expect(hold.room('water')).toBe(0)
  })

  it('unloads only what it carries and bumps its version on change only', () => {
    const hold = new CargoHold(truckBay)
    hold.load('water', 4)
    const v = hold.version
    expect(hold.unload('water', 10)).toBe(4)
    expect(hold.unload('water', 1)).toBe(0)
    expect(hold.version).toBe(v + 1)
    expect(hold.empty).toBe(true)
  })

  it('fills the bay from the floor up, by the rating nearer its limit', () => {
    const hold = new CargoHold({ ...truckBay, maxMass: 2500 })
    const floor = truckBay.center.y - truckBay.halfExtents.y
    hold.load('gas', 25)
    // 700 kg of 2500, 1 m³ of 8: the mass sets the level.
    expect(hold.share).toBeCloseTo(700 / 2500)
    expect(hold.center.y).toBeCloseTo(floor + hold.share * truckBay.halfExtents.y)
    hold.load('firewood', 200)
    expect(hold.share).toBeLessThanOrEqual(1)
    hold.unload('gas', 25)
    hold.unload('firewood', 200)
    expect(hold.share).toBe(0)
  })
})

describe('dev ballast', () => {
  it('takes no room, only mass, even in a bay full by volume', () => {
    const hold = new CargoHold({ ...truckBay, maxMass: 1000, maxVolume: 1 })
    hold.load('firewood', 10)
    expect(hold.room('dev')).toBe(700)
    expect(hold.load('dev', 2000)).toBe(700)
    expect(hold.share).toBe(1)
  })
})

describe('CargoSite', () => {
  const site = () => new CargoSite({ id: 's', supplies: ['food', 'water'], accepts: ['firewood'] })

  it('loads only what it supplies', () => {
    const hold = new CargoHold(truckBay)
    const s = site()
    expect(s.loadInto(hold, 'food', 5)).toBe(5)
    expect(s.loadInto(hold, 'gas', 5)).toBe(0)
  })

  it('counts accepted goods as delivered, takes its own goods back without counting them', () => {
    const hold = new CargoHold(truckBay)
    hold.load('firewood', 3)
    hold.load('food', 2)
    hold.load('gas', 1)
    const s = site()
    expect(s.unloadFrom(hold, 'firewood', 3)).toBe(3)
    expect(s.unloadFrom(hold, 'food', 2)).toBe(2)
    expect(s.unloadFrom(hold, 'gas', 1)).toBe(0)
    expect(s.delivered.firewood).toBe(3)
    expect(s.totalDelivered()).toBe(3)
  })
})
