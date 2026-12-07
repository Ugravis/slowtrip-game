import { afterEach, describe, expect, it, vi } from 'vitest'
import { inputManager } from '@/game/input'
import { VEHICLES } from '@/game/vehicle'
import { vehicleSpecs } from './liveSpecs'
import { vehicleCargo } from './cargoStore'
import { interiorDoors } from './interiorStore'
import { FACTORY_FITS, fittedHitches, useFitStore } from './fitStore'
import { closeGarage, fitAllHuds, fitVehicle, openGarage, resetGarage } from './garageActions'
import { GARAGE_ANIMATION_MS, isGarageOpen, useGarageStore } from './garageStore'

afterEach(() => {
  vi.useRealTimers()
})

describe('garage visit', () => {
  it('pauses the keys, then Back restores the fit on entry', () => {
    vi.useFakeTimers()
    openGarage('solidAxle:1')
    expect(isGarageOpen()).toBe(true)
    expect(inputManager.suspended).toBe(true)
    fitVehicle({ hitch: 'ball', headColor: '#ff0000' })
    expect(fittedHitches['solidAxle:1'].hitch?.kind).toBe('ball')
    closeGarage(false)
    expect(useGarageStore.getState().phase).toBe('closing')
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(isGarageOpen()).toBe(false)
    expect(inputManager.suspended).toBe(false)
    expect(useFitStore.getState().vehicles['solidAxle:1']).toEqual(FACTORY_FITS.solidAxle)
    expect(fittedHitches['solidAxle:1'].hitch?.kind).toBe('combined')
  })

  it('Save keeps the fit; Reset brings the factory one back', () => {
    vi.useFakeTimers()
    openGarage('tractor:1')
    fitVehicle({ hitch: 'fifthHigh' })
    closeGarage(true)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(useFitStore.getState().vehicles['tractor:1'].hitch).toBe('fifthHigh')
    openGarage('tractor:1')
    resetGarage()
    closeGarage(true)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(useFitStore.getState().vehicles['tractor:1']).toEqual(FACTORY_FITS.tractor)
  })
})

describe('fit-out layouts', () => {
  it('swaps room, bay and weight, and Back puts the factory layout back', () => {
    vi.useFakeTimers()
    const spec = vehicleSpecs['van4x4:1']
    const factory = { mass: spec.mass, interior: spec.interior, cargo: spec.cargo }
    openGarage('van4x4:1')
    fitVehicle({ layout: 'expedition' })
    expect(spec.mass).toBe(factory.mass - 130)
    expect(spec.cargo!.maxMass).toBe(450)
    expect(vehicleCargo['van4x4:1'].bay).toBe(spec.cargo)
    expect(interiorDoors['van4x4:1']!.spec).toBe(spec.interior)
    expect(spec.interior).not.toBe(factory.interior)
    // The vehicle's own spec changed, never its model's.
    expect(VEHICLES.van4x4.spec.mass).toBe(factory.mass)
    closeGarage(false)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(spec.mass).toBe(factory.mass)
    expect(spec.interior).toBe(factory.interior)
    expect(spec.cargo).toBe(factory.cargo)
  })

  it('refuses a layout whose bay the load on board would overflow', () => {
    vi.useFakeTimers()
    openGarage('van4x4:1')
    vehicleCargo['van4x4:1'].load('firewood', 9)
    const before = vehicleCargo['van4x4:1'].mass
    fitVehicle({ layout: 'lounge' })
    expect(useFitStore.getState().vehicles['van4x4:1'].layout).toBe(FACTORY_FITS.van4x4.layout)
    expect(vehicleCargo['van4x4:1'].mass).toBe(before)
    vehicleCargo['van4x4:1'].unload('firewood', 9)
    closeGarage(false)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
  })

  it('gives the head-up display color to every vehicle', () => {
    fitAllHuds('#7fe7ff')
    expect(Object.values(useFitStore.getState().vehicles).every((f) => f.hudColor === '#7fe7ff')).toBe(true)
    fitAllHuds(FACTORY_FITS.pickup.hudColor)
  })
})
