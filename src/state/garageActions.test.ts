import { afterEach, describe, expect, it, vi } from 'vitest'
import { inputManager } from '@/game/input'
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
