import { afterEach, describe, expect, it, vi } from 'vitest'
import { VEHICLES } from '@/game/vehicle'
import { unitName } from '@/i18n'
import { vehicleCargo } from './cargoStore'
import { FACTORY_FITS, useFitStore } from './fitStore'
import { closeGarage, fitVehicle, openGarage } from './garageActions'
import { GARAGE_ANIMATION_MS } from './garageStore'
import { vehicleSpecs } from './liveSpecs'
import { vehicleFuel } from './vehicleStore'

// The game holds one vehicle of each model for now: a second pick-up, for these tests only.
vi.mock('@/game/vehicle/units', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/game/vehicle/units')>()
  const units = [...real.VEHICLE_UNITS, real.vehicleUnit('pickup', 2)]
  return {
    ...real,
    VEHICLE_UNITS: units,
    perVehicle: <T>(make: (unit: (typeof units)[number], model: ReturnType<typeof real.modelOf>) => T) =>
      Object.fromEntries(units.map((u) => [u, make(u, real.modelOf(u))])),
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('two vehicles of one model', () => {
  it('start alike, then each keeps its own paint', () => {
    vi.useFakeTimers()
    const fits = () => useFitStore.getState().vehicles
    expect(fits()['pickup:2']).toEqual(FACTORY_FITS.pickup)
    const paint = fits()['pickup:2'].paint
    openGarage('pickup:2')
    fitVehicle({ paint: { ...paint, body: { ...paint.body, color: '#123456' } } })
    closeGarage(true)
    vi.advanceTimersByTime(GARAGE_ANIMATION_MS)
    expect(fits()['pickup:2'].paint.body.color).toBe('#123456')
    expect(fits()['pickup:1']).toEqual(FACTORY_FITS.pickup)
  })

  it('own their spec, tank and hold apart from their model', () => {
    expect(vehicleSpecs['pickup:2']).not.toBe(vehicleSpecs['pickup:1'])
    expect(vehicleSpecs['pickup:2']).not.toBe(VEHICLES.pickup.spec)
    expect(vehicleFuel['pickup:2']).not.toBe(vehicleFuel['pickup:1'])
    vehicleCargo['pickup:2'].load('firewood', 1)
    expect(vehicleCargo['pickup:1'].empty).toBe(true)
    vehicleCargo['pickup:2'].unload('firewood', 1)
  })

  it('are told apart by a number, only when the map holds both', () => {
    expect(unitName('en', 'pickup:2', ['pickup:1', 'pickup:2'])).toMatch(/ 2$/)
    expect(unitName('en', 'pickup:1', ['pickup:1', 'solidAxle:1'])).not.toMatch(/\d$/)
  })
})
