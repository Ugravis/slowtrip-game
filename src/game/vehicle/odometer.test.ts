import { describe, expect, it } from 'vitest'
import { FuelTank } from './fuel'
import { ODOMETER_MIN_SPEED, Odometer, averageFlow, sumTrips, tripOf } from './odometer'
import { VEHICLES } from './vehicleConfig'

describe('Odometer', () => {
  it('counts distance both ways, engine time and top speed with the engine on', () => {
    const o = new Odometer()
    o.step(10, true, 2)
    o.step(-5, true, 2)
    expect(o.distance).toBeCloseTo(30)
    expect(o.engineTime).toBeCloseTo(4)
    expect(o.topSpeed).toBe(10)
  })

  it('ignores a settling chassis and speeds reached without the engine', () => {
    const o = new Odometer()
    o.step(ODOMETER_MIN_SPEED / 2, false, 10)
    o.step(30, false, 1)
    expect(o.distance).toBeCloseTo(30)
    expect(o.engineTime).toBe(0)
    expect(o.topSpeed).toBe(0)
  })
})

describe('trip', () => {
  it('keeps the fuel burned across a refill', () => {
    const tank = new FuelTank(VEHICLES.sedan.spec.fuel)
    const before = tank.level
    tank.consume(3600, 1)
    const burned = before - tank.level
    expect(tank.burned).toBeCloseTo(burned)
    tank.refill(1000, 1000)
    expect(tank.full).toBe(true)
    expect(tank.burned).toBeCloseTo(burned)
    expect(tank.refueled).toBeCloseTo(burned)
    tank.resetTotals()
    expect(tank.burned).toBe(0)
  })

  it('averages the draw over the engine time, in liters per minute', () => {
    expect(averageFlow({ fuelUsed: 2, engineTime: 120 })).toBeCloseTo(1)
    expect(averageFlow({ fuelUsed: 0, engineTime: 0 })).toBe(0)
  })

  it('adds trips up, the top speed being the fastest', () => {
    const o = new Odometer()
    o.step(20, true, 1)
    const tank = new FuelTank(VEHICLES.sedan.spec.fuel)
    const a = tripOf(o, tank)
    const sum = sumTrips([a, { ...a, topSpeed: 5 }])
    expect(sum.distance).toBeCloseTo(40)
    expect(sum.engineTime).toBeCloseTo(2)
    expect(sum.topSpeed).toBe(20)
  })
})
