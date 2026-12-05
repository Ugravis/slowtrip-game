import { Odometer, VEHICLE_IDS, sumTrips, tripOf, type Trip, type VehicleId } from '@/game/vehicle'
import { usePauseStore } from './pauseStore'
import { vehicleFuel } from './vehicleStore'

/**
 * Each vehicle's odometer, stepped with the physics, so kept out of React state like the fuel; the HUD,
 * the garage and the pause menu poll it. Kept across hot updates.
 */
export const vehicleOdometers: Record<VehicleId, Odometer> =
  import.meta.hot?.data.odometers ?? (Object.fromEntries(VEHICLE_IDS.map((id) => [id, new Odometer()])) as Record<VehicleId, Odometer>)
if (import.meta.hot) import.meta.hot.data.odometers = vehicleOdometers

/** Seconds of game played: the garage counts, the pause menu does not. */
export const gameClock: { playTime: number } = import.meta.hot?.data.clock ?? { playTime: 0 }
if (import.meta.hot) import.meta.hot.data.clock = gameClock

const CLOCK_TICK_MS = 1000
/** Longest tick counted, in seconds: a hidden tab, its timers throttled, adds next to nothing. */
const MAX_CLOCK_TICK = 2

/**
 * Runs the play clock on the wall clock, not the physics (stopped in the garage). Returns the stop.
 */
export const startPlayClock = (): (() => void) => {
  let last = performance.now()
  const id = window.setInterval(() => {
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, MAX_CLOCK_TICK)
    last = now
    if (!usePauseStore.getState().open) gameClock.playTime += dt
  }, CLOCK_TICK_MS)
  return () => window.clearInterval(id)
}

/** What `id` has done since the game began. */
export const vehicleTrip = (id: VehicleId): Trip => tripOf(vehicleOdometers[id], vehicleFuel[id])

/** What the whole fleet has done since the game began. */
export const fleetTrip = (): Trip => sumTrips(VEHICLE_IDS.map(vehicleTrip))

/** A new game: odometers, fuel totals and the clock back to zero. */
export const resetStats = (): void => {
  for (const id of VEHICLE_IDS) {
    vehicleOdometers[id].reset()
    vehicleFuel[id].resetTotals()
  }
  gameClock.playTime = 0
}
