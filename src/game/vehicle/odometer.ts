import type { FuelTank } from './fuel'

/** Below this speed, in m/s, the odometer stands still: a parked chassis settling on its springs must not count. */
export const ODOMETER_MIN_SPEED = 0.1

/** One vehicle's running record since the game began: distance covered, time with the engine on, top speed. */
export class Odometer {
  /** Meters covered, driven or towed. */
  distance = 0
  /** Seconds with the engine running. */
  engineTime = 0
  /** Fastest speed with the engine running, in m/s (a vehicle flung or towed does not set it). */
  topSpeed = 0

  /** One physics step at `speed` (m/s, signed along the vehicle), `running` whether the engine turns. */
  step(speed: number, running: boolean, dt: number): void {
    const v = Math.abs(speed)
    if (v >= ODOMETER_MIN_SPEED) this.distance += v * dt
    if (!running) return
    this.engineTime += dt
    if (v > this.topSpeed) this.topSpeed = v
  }

  reset(): void {
    this.distance = 0
    this.engineTime = 0
    this.topSpeed = 0
  }
}

/** What a vehicle, or the whole fleet, has done since the game began. */
export interface Trip {
  /** Meters. */
  distance: number
  /** Liters burned. */
  fuelUsed: number
  /** Liters pumped in. */
  refueled: number
  /** Seconds with the engine running. */
  engineTime: number
  /** m/s. */
  topSpeed: number
}

export const tripOf = (odometer: Odometer, tank: FuelTank): Trip => ({
  distance: odometer.distance,
  fuelUsed: tank.burned,
  refueled: tank.refueled,
  engineTime: odometer.engineTime,
  topSpeed: odometer.topSpeed,
})

/** Average draw while the engine ran, in liters per minute like the fuel gauge; 0 before it ever ran. */
export const averageFlow = (trip: Pick<Trip, 'fuelUsed' | 'engineTime'>): number => (trip.engineTime > 0 ? (trip.fuelUsed / trip.engineTime) * 60 : 0)

/** The fleet's record: everything added up, the top speed the fastest of them. */
export const sumTrips = (trips: readonly Trip[]): Trip =>
  trips.reduce(
    (sum, t) => ({
      distance: sum.distance + t.distance,
      fuelUsed: sum.fuelUsed + t.fuelUsed,
      refueled: sum.refueled + t.refueled,
      engineTime: sum.engineTime + t.engineTime,
      topSpeed: Math.max(sum.topSpeed, t.topSpeed),
    }),
    { distance: 0, fuelUsed: 0, refueled: 0, engineTime: 0, topSpeed: 0 },
  )
