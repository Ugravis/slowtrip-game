import { beforeEach, describe, expect, it } from 'vitest'
import { VEHICLE_UNITS } from '@/game/vehicle'
import { MAX_LIT_VEHICLES, useVehicleStore, vehicleIgnition } from './vehicleStore'

const initial = useVehicleStore.getState()

describe('vehicle store', () => {
  beforeEach(() => useVehicleStore.setState(initial, true))

  it('keeps at most three vehicles lit, the oldest going dark first', () => {
    const s = () => useVehicleStore.getState()
    const lit = VEHICLE_UNITS.slice(0, MAX_LIT_VEHICLES + 1)
    for (const id of lit) {
      s().setActive(id)
      s().toggleLights()
    }
    expect(s().litOrder).toEqual(lit.slice(1))
    expect(s().vehicles[lit[0]!].lights).toBe(false)
    for (const id of lit.slice(1)) expect(s().vehicles[id].lights).toBe(true)
  })

  it('turning lights off frees their slot', () => {
    const s = () => useVehicleStore.getState()
    s().toggleLights()
    s().toggleLights()
    expect(s().litOrder).toEqual([])
  })

  it('Shift+Tab goes to the previous vehicle, wrapping around', () => {
    const s = () => useVehicleStore.getState()
    s().setActive(VEHICLE_UNITS[0]!)
    s().switchVehicle(-1)
    expect(s().active).toBe(VEHICLE_UNITS[VEHICLE_UNITS.length - 1])
    s().switchVehicle()
    expect(s().active).toBe(VEHICLE_UNITS[0])
  })

  it('sets the parking brake of a vehicle not driven, the active one untouched', () => {
    const s = () => useVehicleStore.getState()
    s().setActive(VEHICLE_UNITS[0]!)
    s().setHandbrake(VEHICLE_UNITS[1]!, false)
    expect(s().vehicles[VEHICLE_UNITS[1]!].handbrake).toBe(false)
    expect(s().vehicles[VEHICLE_UNITS[0]!].handbrake).toBe(true)
  })

  it('rear steering is on by default', () => {
    for (const id of VEHICLE_UNITS) expect(useVehicleStore.getState().vehicles[id].rearSteer).toBe(true)
  })

  it('stops the engine of the vehicle left behind, on getting out or switching', () => {
    const s = () => useVehicleStore.getState()
    const start = (): void => {
      const ig = vehicleIgnition[s().active]
      ig.update(false, true, 0)
      ig.update(true, true, ig.crankTime * 1.1)
      expect(ig.on).toBe(true)
    }
    s().setActive(VEHICLE_UNITS[0]!)
    start()
    s().park()
    expect(vehicleIgnition[VEHICLE_UNITS[0]!].on).toBe(false)
    start()
    s().switchVehicle()
    expect(vehicleIgnition[VEHICLE_UNITS[0]!].on).toBe(false)
    expect(s().vehicles[VEHICLE_UNITS[0]!].handbrake).toBe(true)
  })
})
