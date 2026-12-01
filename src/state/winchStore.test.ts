import { beforeEach, describe, expect, it } from 'vitest'
import type { Anchor } from '@/game/winch'
import { useVehicleStore } from './vehicleStore'
import { activeWinches, useWinchStore } from './winchStore'

const post = (id: string, z: number): Anchor => ({ id, kind: 'bollard', position: { x: 0, y: 0.5, z }, radius: 0.1 })
const store = () => useWinchStore.getState()

describe('winch menu', () => {
  beforeEach(() => {
    useVehicleStore.getState().setActive('truck')
    for (const w of activeWinches()) w.detach()
    useWinchStore.setState({ selecting: false, selection: 1, hooked: 0 })
    // Front fairlead at z = -4, rear at z = 4.
    activeWinches()[0]!.fairlead.z = -4
    activeWinches()[1]!.fairlead.z = 4
  })

  it('opens on the front winch, its anchors showing', () => {
    store().toggle()
    expect(store()).toMatchObject({ selecting: true, selection: 0b01 })
  })

  it('tabs to an unhooked winch straight into picking, then offers "all" once two are hooked', () => {
    store().toggle()
    store().pick(post('front', -10))
    expect(store()).toMatchObject({ selecting: false, hooked: 0b01 })
    store().cycle(1)
    expect(store()).toMatchObject({ selection: 0b10, selecting: true })
    store().pick(post('rear', 10))
    expect(store().hooked).toBe(0b11)
    store().cycle(1)
    expect(store()).toMatchObject({ selection: 0b11, selecting: false })
    store().cycle(1)
    expect(store().selection).toBe(0b01)
  })

  it('unhooks the whole selection with T', () => {
    store().toggle()
    store().pick(post('front', -10))
    store().cycle(1)
    store().pick(post('rear', 10))
    store().selectHooked()
    store().toggle()
    expect(store()).toMatchObject({ hooked: 0, selection: 0b01 })
    expect(activeWinches().every((w) => !w.attached)).toBe(true)
  })

  it('cancels a picking without unhooking the others', () => {
    store().toggle()
    store().pick(post('front', -10))
    store().cycle(1)
    store().toggle()
    expect(store()).toMatchObject({ selecting: false, hooked: 0b01 })
  })

  it('combines hooked winches with the checkboxes, never an unhooked one, never none', () => {
    store().toggle()
    store().pick(post('front', -10))
    // Rear unhooked: its checkbox selects it alone, picking.
    store().toggleSelected(1)
    expect(store()).toMatchObject({ selection: 0b10, selecting: true })
    store().pick(post('rear', 10))
    store().toggleSelected(0)
    expect(store().selection).toBe(0b11)
    store().toggleSelected(1)
    expect(store().selection).toBe(0b01)
    store().toggleSelected(0)
    expect(store().selection).toBe(0b01)
  })

  it('opens on the next winch when the menu is closed (Shift+T)', () => {
    store().cycle(1)
    expect(store()).toMatchObject({ selection: 0b10, selecting: true })
  })
})
