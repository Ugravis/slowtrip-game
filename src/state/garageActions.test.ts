import { afterEach, describe, expect, it, vi } from 'vitest'
import { inputManager } from '@/game/input'
import { VEHICLES } from '@/game/vehicle'
import { vehicleCargo } from './cargoStore'
import { interiorDoors } from './interiorStore'
import { FACTORY_FITS, fittedHitches, useFitStore } from './fitStore'
import { closeGarage, fitVehicle, openGarage, resetGarage } from './garageActions'
import { GARAGE_ANIMATION_MS, isGarageOpen, useGarageStore } from './garageStore'

afterEach(() => {
  vi.useRealTimers()
})

describe('garage visit', () => {
  it('pauses the keys, then Back restores the fit on entry', () => {
    vi.useFakeTimers()
    openGarage('solidAxle')
    expect(isGarageOpen()).toBe(true)
    expect(inputManager.suspended).toBe(true)
    fitVehicle({ hitch: 'ball', headColor: '#ff0000' })
    expect(fittedHitches.solidAxle.hitch?.kind).toBe('ball')
    closeGarage(false)
    expect(useGarageStore.getState().phase).toBe('closing')
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(isGarageOpen()).toBe(false)
    expect(inputManager.suspended).toBe(false)
    expect(useFitStore.getState().vehicles.solidAxle).toEqual(FACTORY_FITS.solidAxle)
    expect(fittedHitches.solidAxle.hitch?.kind).toBe('combined')
  })

  it('Save keeps the fit; Reset brings the factory one back', () => {
    vi.useFakeTimers()
    openGarage('tractor')
    fitVehicle({ hitch: 'fifthHigh' })
    closeGarage(true)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(useFitStore.getState().vehicles.tractor.hitch).toBe('fifthHigh')
    openGarage('tractor')
    resetGarage()
    closeGarage(true)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(useFitStore.getState().vehicles.tractor).toEqual(FACTORY_FITS.tractor)
  })
})

describe('fit-out layouts', () => {
  it('swaps room, bay and weight, and Back puts the factory layout back', () => {
    vi.useFakeTimers()
    const spec = VEHICLES.van4x4.spec
    const factory = { mass: spec.mass, interior: spec.interior, cargo: spec.cargo }
    openGarage('van4x4')
    fitVehicle({ layout: 'expedition' })
    expect(spec.mass).toBe(factory.mass - 130)
    expect(spec.cargo!.maxMass).toBe(450)
    expect(vehicleCargo.van4x4.bay).toBe(spec.cargo)
    expect(interiorDoors.van4x4!.spec).toBe(spec.interior)
    expect(spec.interior).not.toBe(factory.interior)
    closeGarage(false)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(spec.mass).toBe(factory.mass)
    expect(spec.interior).toBe(factory.interior)
    expect(spec.cargo).toBe(factory.cargo)
  })

  it('refuses a layout whose bay the load on board would overflow', () => {
    vi.useFakeTimers()
    openGarage('van4x4')
    vehicleCargo.van4x4.load('firewood', 9)
    const before = vehicleCargo.van4x4.mass
    fitVehicle({ layout: 'lounge' })
    expect(useFitStore.getState().vehicles.van4x4.layout).toBe(FACTORY_FITS.van4x4.layout)
    expect(vehicleCargo.van4x4.mass).toBe(before)
    vehicleCargo.van4x4.unload('firewood', 9)
    closeGarage(false)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
  })
})
