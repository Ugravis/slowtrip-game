import { describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN, Drivetrain, distributeDrive, type DrivetrainState } from './drivetrain'
import type { GearboxSpec } from './gearbox'
import { VEHICLES, buildWheelSpecs } from './vehicleConfig'

const MU = 1
const pickup = buildWheelSpecs(VEHICLES.independent.spec)
const truck = buildWheelSpecs(VEHICLES.truck.spec)
const { tuning: T } = VEHICLES.solidAxle

const split = (wheels: typeof pickup, total: number, loads: number[], state: Partial<DrivetrainState> = {}) => {
  const out = wheels.map(() => 0)
  distributeDrive(total, wheels, loads, wheels.length / 2, { ...DEFAULT_DRIVETRAIN, ...state }, MU, out)
  return out
}

describe('distributeDrive', () => {
  const even = [5000, 5000, 5000, 5000]

  it('2WD drives the rear axle only', () => {
    expect(split(pickup, 4000, even)).toEqual([0, 0, 2000, 2000])
  })

  it('all-wheel drive splits evenly', () => {
    expect(split(pickup, 4000, even, { allWheelDrive: true })).toEqual([1000, 1000, 1000, 1000])
  })

  it('open diff: a lifted wheel leaves its axle with nothing', () => {
    expect(split(pickup, 4000, [5000, 5000, 0, 5000])).toEqual([0, 0, 0, 0])
  })

  it('open diff caps both wheels at the weaker one', () => {
    expect(split(pickup, 4000, [5000, 5000, 500, 5000])).toEqual([0, 0, 500, 500])
  })

  it('locked diff sends the force to the wheel that grips', () => {
    expect(split(pickup, 4000, [5000, 5000, 0, 5000], { diffLock: true })).toEqual([0, 0, 0, 4000])
  })

  it('AWD: an axle that cannot put its share down passes it on', () => {
    const out = split(pickup, 4000, [5000, 5000, 0, 5000], { allWheelDrive: true })
    expect(out).toEqual([2000, 2000, 0, 0])
  })

  it('keeps the sign of reverse', () => {
    expect(split(pickup, -4000, even)).toEqual([0, 0, -2000, -2000])
  })

  it('6x6 in 2WD drives the tandem only', () => {
    const out = split(truck, 6000, truck.map(() => 5000))
    expect(out).toEqual([0, 0, 1500, 1500, 1500, 1500])
  })
})

describe('Drivetrain', () => {
  const DT = 1 / 60
  const tuning = { frictionSlip: 1, lowRangeRatio: 2.6, engineForce: 1000 }

  it('eases the wheel force instead of stepping it, and drops it at once off the throttle', () => {
    const dt = new Drivetrain(pickup, 2, VEHICLES.independent.spec.gearbox, 2000)
    const loads = [5000, 5000, 5000, 5000].map((load) => ({ load }))
    dt.split(4000, loads, tuning, DT)
    expect(dt.force[2]).toBeGreaterThan(0)
    expect(dt.force[2]).toBeLessThan(2000 * 0.3)
    for (let i = 0; i < 60; i++) dt.split(4000, loads, tuning, DT)
    expect(dt.force[2]).toBeCloseTo(2000, 0)
    dt.split(0, loads, tuning, DT)
    expect(dt.force[2]).toBe(0)
  })
})

describe('Drivetrain low range', () => {
  const range = (gearbox: GearboxSpec) => {
    const dt = new Drivetrain(pickup, 2, gearbox, 2000)
    dt.update({ ...DEFAULT_DRIVETRAIN, lowRange: true }, 1, 0, T, 1 / 60)
    return dt.lowRange
  }

  it('engages only with a transfer case', () => {
    const { gearbox } = VEHICLES.independent.spec
    expect(range(gearbox)).toBe(true)
    expect(range({ ...gearbox, lowRange: false })).toBe(false)
  })
})

describe('Drivetrain load and limit', () => {
  const DT = 1 / 60
  const MASS = 2000
  /**
   * Full throttle for `seconds`; `mu` sets the grip. Held: the vehicle stays put; free: the push alone
   * moves it. Held still, the launch builds the push over a few seconds.
   */
  const push = (mu: number, free = false, seconds = 1) => {
    const dt = new Drivetrain(pickup, 2, VEHICLES.independent.spec.gearbox, MASS)
    const state = { ...DEFAULT_DRIVETRAIN, allWheelDrive: true }
    const loads = [5000, 5000, 5000, 5000].map((load) => ({ load }))
    let v = 0
    for (let i = 0; i < seconds / DT; i++) {
      dt.update(state, 1, v, T, DT)
      const total = T.engineForce * 4 * dt.gearbox.traction
      dt.split(total, loads, { ...T, frictionSlip: mu }, DT)
      if (free) v += (dt.force.reduce((a, f) => a + f, 0) / MASS) * DT
    }
    return dt
  }

  it('held still with good grip: full load, power-limited', () => {
    const dt = push(2, false, 3)
    expect(dt.load).toBeGreaterThan(0.9)
    expect(dt.limit).toBe('power')
  })

  it('held still on ice: grip-limited', () => {
    expect(push(0.1).limit).toBe('grip')
  })

  it('accelerating freely: light load, no limit', () => {
    const dt = push(2, true)
    expect(dt.load).toBeLessThan(0.3)
    expect(dt.limit).toBe(null)
  })
})

describe('Drivetrain hardware', () => {
  it('ignores all-wheel drive and diff lock without the hardware', () => {
    const wheels = buildWheelSpecs(VEHICLES.sedan.spec)
    const { spec } = VEHICLES.sedan
    const dt = new Drivetrain(wheels, 2, spec.gearbox, spec.mass, spec.driveline)
    dt.update({ allWheelDrive: true, diffLock: true, lowRange: true }, 1, 0, T, 1 / 60)
    // Front-wheel drive only, open diffs, no low range.
    expect(dt.driven).toEqual([true, true, false, false])
    expect(dt.diffLock).toBe(false)
    expect(dt.lowRange).toBe(false)
    // A lifted front wheel leaves the open axle with nothing.
    for (let i = 0; i < 60; i++) dt.split(4000, [0, 5000, 5000, 5000].map((load) => ({ load })), { frictionSlip: 1, lowRangeRatio: 2.6, engineForce: 1000 }, 1 / 60)
    expect(dt.force.every((f) => f === 0)).toBe(true)
  })
})

describe('Drivetrain launch', () => {
  const DT = 1 / 60
  const MASS = 2000
  /** Total wheel force each step at full throttle for `seconds`, the vehicle held at `speed`. */
  const launch = (lowRange: boolean, seconds: number, speed = 0, grade = 0) => {
    const dt = new Drivetrain(pickup, 2, VEHICLES.solidAxle.spec.gearbox, MASS)
    const state = { ...DEFAULT_DRIVETRAIN, allWheelDrive: true, lowRange }
    const loads = [8000, 8000, 8000, 8000].map((load) => ({ load }))
    const forces: number[] = []
    for (let i = 0; i < seconds / DT; i++) {
      dt.update(state, 1, speed, T, DT)
      dt.split(T.engineForce * 4 * dt.gearbox.traction, loads, { ...T, frictionSlip: 2 }, DT, grade)
      forces.push(dt.force.reduce((a, f) => a + f, 0))
    }
    return { forces, full: T.engineForce * 4 * dt.gearbox.traction }
  }

  // A full pedal from a standstill put the whole converter-multiplied force down within 0.1 s.
  it('builds the push progressively from a standstill', () => {
    const { forces, full } = launch(false, 0.5)
    expect(forces[5]! / MASS).toBeLessThan(0.5)
    expect(forces.at(-1)! / MASS).toBeLessThan(3)
    expect(forces.at(-1)!).toBeLessThan(full * 0.4)
  })

  it('builds it just as gently in low range', () => {
    const high = launch(false, 0.5).forces
    const low = launch(true, 0.5).forces
    low.forEach((f, i) => expect(f).toBeCloseTo(high[i]!, 0))
  })

  it('holds the vehicle on a slope at once', () => {
    const grade = Math.sin((20 * Math.PI) / 180)
    const { forces } = launch(true, 0.3, 0, grade)
    expect(forces.at(-1)!).toBeGreaterThan(0.9 * MASS * 9.81 * grade)
  })

  it('leaves the push alone once rolling', () => {
    const { forces, full } = launch(false, 0.5, 5)
    expect(forces.at(-1)!).toBeGreaterThan(full * 0.95)
  })
})
