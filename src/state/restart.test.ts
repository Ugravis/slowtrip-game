import { describe, expect, it } from 'vitest'
import { inputManager } from '@/game/input'
import { VEHICLES } from '@/game/vehicle'
import { vehicleCargo } from './cargoStore'
import { FACTORY_FITS, useFitStore } from './fitStore'
import { closeGarage, fitVehicle, openGarage } from './garageActions'
import { interiorDoors } from './interiorStore'
import { closePause, openPause, usePauseStore } from './pauseStore'
import { restartGame } from './restart'
import { useVehicleStore, vehicleDamage, vehicleFuel, vehicleIgnition } from './vehicleStore'

describe('pause', () => {
  it('suspends the keys while open', () => {
    openPause()
    expect(usePauseStore.getState().open).toBe(true)
    expect(inputManager.suspended).toBe(true)
    expect(inputManager.lockBlocked).toBe(true)
    closePause(false)
    expect(usePauseStore.getState().open).toBe(false)
    expect(inputManager.suspended).toBe(false)
    expect(inputManager.lockBlocked).toBe(false)
  })
})

describe('restart', () => {
  it('puts the game back as it started and rebuilds the actors', () => {
    openGarage('van4x4:1')
    fitVehicle({ layout: 'expedition', headColor: '#ff0000' })
    closeGarage(true)
    vehicleCargo['van4x4:1'].load('firewood', 2)
    vehicleFuel['van4x4:1'].setShare(0.2)
    vehicleDamage['van4x4:1'].setShare(0.7)
    interiorDoors['van4x4:1']!.toggle(0)
    useVehicleStore.getState().setActive('van4x4:1')
    const run = usePauseStore.getState().run

    restartGame()

    expect(vehicleCargo['van4x4:1'].mass).toBe(0)
    expect(useFitStore.getState().vehicles['van4x4:1']).toEqual(FACTORY_FITS.van4x4)
    expect(interiorDoors['van4x4:1']!.spec).toBe(VEHICLES.van4x4.spec.interior)
    expect(interiorDoors['van4x4:1']!.open.some(Boolean)).toBe(false)
    expect(vehicleFuel['van4x4:1'].full).toBe(true)
    expect(vehicleDamage['van4x4:1'].points).toBe(0)
    expect(vehicleIgnition['van4x4:1'].on).toBe(false)
    expect(useVehicleStore.getState().active).toBe(useVehicleStore.getInitialState().active)
    expect(usePauseStore.getState().run).toBe(run + 1)
  })
})
