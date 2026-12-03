import { describe, expect, it } from 'vitest'
import { FUEL_TIME_SCALE, FuelTank, MAX_FILL_TIME, REFUEL_TIME_SCALE, fuelFlow, type FuelLoad } from './fuel'
import { NOMINAL_PRESSURE } from './tirePressure'
import { VEHICLES, VEHICLE_IDS } from './vehicleConfig'

const sedan = VEHICLES.sedan.spec
const idle: FuelLoad = {
  running: true,
  rpm: sedan.gearbox.idleRpm,
  throttle: 0,
  speed: 0,
  allWheelDrive: false,
  diffLock: false,
  lowRange: false,
  tirePressure: NOMINAL_PRESSURE,
  mass: 1300,
  dragArea: 0.8,
}
const flow = (patch: Partial<FuelLoad>, spec = sedan) => fuelFlow(spec.fuel, spec.gearbox, { ...idle, ...patch })

describe('fuelFlow', () => {
  it('burns the idle flow at idle and nothing with the engine off', () => {
    expect(flow({})).toBeCloseTo(sedan.fuel.idleFlow)
    expect(flow({ running: false })).toBe(0)
  })

  it('reaches the full flow at peak power', () => {
    expect(flow({ rpm: sedan.gearbox.peakRpm, throttle: 1 })).toBeCloseTo(sedan.fuel.fullFlow, 0)
  })

  it('rises with throttle, engine speed and road speed', () => {
    const base = flow({ rpm: 2500, throttle: 0.3, speed: 10 })
    expect(flow({ rpm: 2500, throttle: 0.6, speed: 10 })).toBeGreaterThan(base)
    expect(flow({ rpm: 3500, throttle: 0.3, speed: 10 })).toBeGreaterThan(base)
    expect(flow({ rpm: 2500, throttle: 0.3, speed: 30 })).toBeGreaterThan(base)
  })

  it('makes the options a real cost: all three nearly double the draw', () => {
    const load = { rpm: 2500, throttle: 0.5, speed: 8 }
    const spec = VEHICLES.solidAxle.spec
    const ratio = flow({ ...load, allWheelDrive: true, diffLock: true, lowRange: true }, spec) / flow(load, spec)
    expect(ratio).toBeGreaterThan(1.65)
    // Standing still at idle, the options cost nothing.
    expect(flow({ allWheelDrive: true, diffLock: true, lowRange: true, tirePressure: 1 })).toBeCloseTo(flow({}))
  })

  it('costs more with all-wheel drive, diff lock, low range and soft tires', () => {
    const spec = VEHICLES.solidAxle.spec
    const load = { rpm: 2500, throttle: 0.5, speed: 8 }
    const base = flow(load, spec)
    for (const patch of [{ allWheelDrive: true }, { diffLock: true }, { lowRange: true }, { tirePressure: 1 }]) {
      expect(flow({ ...load, ...patch }, spec)).toBeGreaterThan(base)
    }
  })
})

describe('FuelTank', () => {
  it('drains at the scaled flow and stops at empty', () => {
    const tank = new FuelTank(sedan.fuel)
    tank.consume(60, 60)
    // 60 L/h for one minute of game time, scaled.
    expect(sedan.fuel.capacity - tank.level).toBeCloseTo(FUEL_TIME_SCALE, 5)
    expect(tank.flow).toBeCloseTo(FUEL_TIME_SCALE)
    tank.consume(1e6, 3600)
    expect(tank.level).toBe(0)
    expect(tank.empty).toBe(true)
  })

  it('refills at the slower of pump and filler neck, up to the capacity', () => {
    const tank = new FuelTank(sedan.fuel)
    tank.setShare(0)
    const added = tank.refill(1000, 1)
    expect(added).toBeCloseTo(Math.max((sedan.fuel.fillRate * REFUEL_TIME_SCALE) / 60, sedan.fuel.capacity / MAX_FILL_TIME))
    tank.refill(1000, 3600)
    expect(tank.full).toBe(true)
    expect(tank.level).toBe(sedan.fuel.capacity)
  })
})

describe('refill time', () => {
  it('fills any tank from empty within MAX_FILL_TIME', () => {
    for (const id of VEHICLE_IDS) {
      const tank = new FuelTank(VEHICLES[id].spec.fuel)
      tank.setShare(0)
      tank.refill(130, MAX_FILL_TIME + 0.01)
      expect(tank.full, id).toBe(true)
    }
  })
})

describe('fleet fuel specs', () => {
  it('has tank shells holding the usable capacity', () => {
    for (const id of VEHICLE_IDS) {
      const { capacity, tanks } = VEHICLES[id].spec.fuel
      const volume = tanks.reduce(
        (v, t) => v + (t.shape === 'box' ? t.size.x * t.size.y * t.size.z : Math.PI * (t.size.x / 2) ** 2 * t.size.z) * 1000,
        0,
      )
      expect(volume, id).toBeGreaterThanOrEqual(capacity)
      expect(volume, id).toBeLessThan(capacity * 1.25)
    }
  })
})
