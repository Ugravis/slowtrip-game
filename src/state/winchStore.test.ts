import { beforeEach, describe, expect, it } from 'vitest'
import type { RigidBody } from '@dimforge/rapier3d-compat'
import type { VehicleUnitId } from '@/game/vehicle'
import type { Anchor } from '@/game/winch'
import { useVehicleStore } from './vehicleStore'
import {
  activeWinches,
  isDriven,
  publishWinch,
  reachableAnchors,
  towLinked,
  useWinchStore,
  vehicleChassis,
  vehicleTowPoints,
  vehicleWinches,
  winchMenuOpen,
  winchOwner,
} from './winchStore'

const post = (id: string, z: number): Anchor => ({ id, kind: 'bollard', position: { x: 0, y: 0.5, z }, radius: 0.1 })
const store = () => useWinchStore.getState()

describe('winch menu', () => {
  beforeEach(() => {
    useVehicleStore.getState().setActive('truck:1')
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

  it("hooks another vehicle's tow point, never its own", () => {
    const front = activeWinches()[0]!
    const place = (t: Anchor, z: number) => Object.assign(t.position, { x: 0, y: 0.5, z })
    vehicleTowPoints['truck:1'].forEach((t) => place(t, -6))
    vehicleTowPoints['sedan:1'].forEach((t) => place(t, -8))
    const out: Anchor[] = []
    // Not on the map: its tow points stay where it was last seen, never offered.
    reachableAnchors(front, 'truck:1', out)
    expect(out.some((a) => a.carrier?.vehicle === 'sedan:1')).toBe(false)
    vehicleChassis['sedan:1'] = {} as RigidBody
    reachableAnchors(front, 'truck:1', out)
    vehicleChassis['sedan:1'] = null
    expect(out.some((a) => a.carrier?.vehicle === 'sedan:1')).toBe(true)
    expect(out.some((a) => a.carrier?.vehicle === 'truck:1')).toBe(false)
    store().toggle()
    store().pick(vehicleTowPoints['truck:1'][1]!)
    expect(front.attached).toBe(false)
    store().pick(vehicleTowPoints['sedan:1'][1]!)
    expect(front.anchor).toBe(vehicleTowPoints['sedan:1'][1])
    expect(towLinked('sedan:1')).toBe(true)
    expect(towLinked('truck:1')).toBe(true)
    expect(towLinked('gt3:1')).toBe(false)
  })

  describe('remote rows: other vehicles\' winches hooked to the active one', () => {
    const tow = (id: VehicleUnitId, label: string) => vehicleTowPoints[id].find((t) => t.id === `tow-${id}-${label}`)!
    const hookOn = (owner: VehicleUnitId, target: VehicleUnitId) => {
      const w = vehicleWinches[owner][0]!
      expect(w.attach(tow(target, 'front'), tow(target, 'front').position, null, 1300)).toBe(true)
      return w
    }

    it('lists them after its own winches, drives and unhooks them from there', () => {
      Object.assign(tow('truck:1', 'front').position, { x: 0, y: 0.5, z: -6 })
      vehicleWinches['independent:1'][0]!.fairlead.z = -10
      const remote = hookOn('independent:1', 'truck:1')
      publishWinch()
      expect(store().rows).toEqual([...vehicleWinches['truck:1'], remote])
      expect(winchOwner(remote)).toBe('independent:1')
      store().select(2)
      expect(store()).toMatchObject({ selection: 0b100, selecting: false })
      expect(isDriven(remote)).toBe(true)
      expect(isDriven(vehicleWinches['truck:1'][0]!)).toBe(false)
      store().toggle()
      expect(remote.attached).toBe(false)
      publishWinch()
      expect(store().rows).toEqual(vehicleWinches['truck:1'])
    })

    it('opens the menu on a vehicle without a winch of its own, never picking for a remote one', () => {
      useVehicleStore.getState().setActive('sedan:1')
      Object.assign(tow('sedan:1', 'front').position, { x: 0, y: 0.5, z: -6 })
      vehicleWinches['independent:1'][0]!.fairlead.z = -10
      const remote = hookOn('independent:1', 'sedan:1')
      publishWinch()
      expect(winchMenuOpen(store())).toBe(true)
      store().pick(tow('truck:1', 'rear'))
      expect(remote.anchor).toBe(tow('sedan:1', 'front'))
      remote.detach()
    })

    it('keeps the selection on its winches when a remote row comes or goes', () => {
      publishWinch()
      store().select(1)
      Object.assign(tow('truck:1', 'front').position, { x: 0, y: 0.5, z: -6 })
      vehicleWinches['independent:1'][0]!.fairlead.z = -10
      const remote = hookOn('independent:1', 'truck:1')
      publishWinch()
      expect(store().selection).toBe(0b10)
      store().select(2)
      remote.detach()
      publishWinch()
      expect(store().selection).toBe(0b1)
    })
  })
})
