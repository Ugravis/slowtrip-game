import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { FuelTank, VEHICLES, VehicleDamage } from '@/game/vehicle'
import { CargoSite } from '@/game/cargo'
import { CargoZone } from './cargoZone'
import { GARAGE_REACH, GarageZone } from './garageZone'
import { FuelPumpZone, HOSE_REACH } from './fuelPumpZone'
import { REPAIR_REACH, RepairZone } from './repairZone'
import type { Interactor } from './interactableZone'
import { InteractionSystem } from './interactionSystem'

const spec = VEHICLES.sedan.spec
/** Sedan whose chassis sits at `x`, unrotated: its filler at x + filler.x. */
const sedanAt = (x: number, fuel = new FuelTank(spec.fuel)): Interactor => ({
  vehicle: 'sedan:1',
  spec,
  speed: 0,
  fuel,
  damage: new VehicleDamage(),
  toWorld: (l: Vec3, out: Vec3) => {
    out.x = l.x + x
    out.y = l.y
    out.z = l.z
    return out
  },
})

const setup = () => {
  const system = new InteractionSystem()
  system.add(new FuelPumpZone('p', { x: 0, y: 1, z: -spec.fuel.filler.z }, 100))
  return system
}

describe('InteractionSystem with a fuel pump', () => {
  it('offers the pump only with the filler in hose reach', () => {
    const system = setup()
    system.update(sedanAt(HOSE_REACH + 1), false, 0.1)
    expect(system.offer).toBeNull()
    system.update(sedanAt(1), false, 0.1)
    expect(system.offer?.prompt).toBe('tankFull')
  })

  it('fills while the key is held, and only then', () => {
    const system = setup()
    const actor = sedanAt(1)
    actor.fuel.setShare(0.5)
    const before = actor.fuel.level
    system.update(actor, false, 1)
    expect(system.offer).toEqual({ prompt: 'refuel', usable: true })
    expect(actor.fuel.level).toBe(before)
    system.update(actor, true, 1)
    expect(actor.fuel.level).toBeGreaterThan(before)
    expect(system.offer?.prompt).toBe('refueling')
    system.update(actor, false, 1)
    expect(system.offer?.prompt).toBe('refuel')
  })

  it('refuses a moving vehicle and nobody at all', () => {
    const system = setup()
    const actor = { ...sedanAt(1), speed: 3 }
    actor.fuel.setShare(0.5)
    system.update(actor, true, 1)
    expect(system.offer).toEqual({ prompt: 'stopToRefuel', usable: false })
    expect(actor.fuel.level).toBe(spec.fuel.capacity / 2)
    system.update(null, true, 1)
    expect(system.offer).toBeNull()
  })

  it('forgets an unregistered zone', () => {
    const system = new InteractionSystem()
    const remove = system.add(new FuelPumpZone('p', { x: 0, y: 1, z: -spec.fuel.filler.z }, 100))
    remove()
    system.update(sedanAt(1), false, 0.1)
    expect(system.offer).toBeNull()
  })
})

describe('InteractionSystem with a repair bay', () => {
  const bay = () => {
    const system = new InteractionSystem()
    system.add(new RepairZone('r', { x: 0, y: 0, z: 0 }))
    return system
  }

  it('repairs fully on one press, the vehicle at rest in reach', () => {
    const system = bay()
    const actor = sedanAt(1)
    actor.damage.setShare(0.9)
    system.update(actor, false, 0.1)
    expect(system.offer).toEqual({ prompt: 'repair', usable: true })
    system.update(actor, true, 0.1)
    expect(actor.damage.level).toBe(0)
    expect(system.offer?.prompt).toBe('noDamage')
  })

  it('refuses a moving vehicle and one out of reach', () => {
    const system = bay()
    const moving = { ...sedanAt(1), speed: 3 }
    moving.damage.setShare(0.5)
    system.update(moving, true, 0.1)
    expect(system.offer).toEqual({ prompt: 'stopToRepair', usable: false })
    expect(moving.damage.level).toBe(0.5)
    system.update(sedanAt(REPAIR_REACH + 1), true, 0.1)
    expect(system.offer).toBeNull()
  })
})

describe('InteractionSystem with a cargo pad', () => {
  const pad = () => {
    const system = new InteractionSystem()
    const zone = new CargoZone(new CargoSite({ id: 'c', supplies: ['food'], accepts: [] }), { x: 0, y: 0, z: 0 })
    system.add(zone)
    return { system, zone }
  }

  it('toggles the window once per press, not while held', () => {
    const { system, zone } = pad()
    const actor = sedanAt(1)
    system.update(actor, true, 0.1)
    system.update(actor, true, 0.1)
    expect(zone.open).toBe(true)
    expect(system.offer?.prompt).toBe('closeCargo')
    system.update(actor, false, 0.1)
    system.update(actor, true, 0.1)
    expect(zone.open).toBe(false)
  })

  it('closes the window when the vehicle drives off', () => {
    const { system, zone } = pad()
    system.update(sedanAt(1), true, 0.1)
    system.update({ ...sedanAt(1), speed: 2 }, false, 0.1)
    expect(zone.open).toBe(false)
    expect(system.offer).toEqual({ prompt: 'stopToLoad', usable: false })
  })

  it('has nothing for a vehicle without a load bay', () => {
    const { system, zone } = pad()
    system.update({ ...sedanAt(1), spec: VEHICLES.gt3.spec }, true, 0.1)
    expect(zone.open).toBe(false)
    expect(system.offer).toEqual({ prompt: 'noCargoBay', usable: false })
  })

  it('opens for a vehicle without a load bay whose trailer has one', () => {
    const { system, zone } = pad()
    system.update({ ...sedanAt(1), spec: VEHICLES.tractor.spec, trailerBay: true }, true, 0.1)
    expect(zone.open).toBe(true)
  })
})

describe('InteractionSystem with a garage', () => {
  it('opens once per press, vehicle parked inside', () => {
    const system = new InteractionSystem()
    const opened: string[] = []
    system.add(new GarageZone('g', { x: 0, y: 0, z: 0 }, (v) => opened.push(v)))
    system.update({ ...sedanAt(1), speed: 3 }, true, 0.1)
    expect(system.offer).toEqual({ prompt: 'stopToGarage', usable: false })
    expect(opened).toEqual([])
    system.update(sedanAt(1), true, 0.1)
    system.update(sedanAt(1), true, 0.1)
    expect(opened).toEqual(['sedan:1'])
    system.update(sedanAt(1), false, 0.1)
    system.update(sedanAt(1), true, 0.1)
    expect(opened).toEqual(['sedan:1', 'sedan:1'])
    system.update(sedanAt(GARAGE_REACH + 1), true, 0.1)
    expect(system.offer).toBeNull()
  })
})
