import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { FuelTank, VEHICLES } from '@/game/vehicle'
import { FuelPumpZone, HOSE_REACH } from './fuelPumpZone'
import type { Interactor } from './interactableZone'
import { InteractionSystem } from './interactionSystem'

const spec = VEHICLES.sedan.spec
/** Sedan whose chassis sits at `x`, unrotated: its filler at x + filler.x. */
const sedanAt = (x: number, fuel = new FuelTank(spec.fuel)): Interactor => ({
  vehicle: 'sedan',
  spec,
  speed: 0,
  fuel,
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
