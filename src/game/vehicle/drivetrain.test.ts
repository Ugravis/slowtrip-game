import { describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN, Drivetrain, distributeDrive, updateAutoRange, type DrivetrainState } from './drivetrain'
import { VEHICLES, buildWheelSpecs } from './vehicleConfig'

const MU = 1
const pickup = buildWheelSpecs(VEHICLES.independent.spec)
const truck = buildWheelSpecs(VEHICLES.truck.spec)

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

describe('updateAutoRange', () => {
  it('engages crawling uphill, not on the flat', () => {
    expect(updateAutoRange(false, 1, 0.3, 1)).toBe(true)
    expect(updateAutoRange(false, 1, 0.02, 1)).toBe(false)
  })

  it('uses the drive direction: reversing down the same slope is not a climb', () => {
    expect(updateAutoRange(false, -1, 0.3, -1)).toBe(false)
    expect(updateAutoRange(false, -1, -0.3, -1)).toBe(true)
  })

  it('rolling back against the throttle counts as stalling, not speed', () => {
    expect(updateAutoRange(false, -5, 0.3, 1)).toBe(true)
  })

  it('holds between the engage and release thresholds', () => {
    expect(updateAutoRange(true, 4, 0.12, 1)).toBe(true)
    expect(updateAutoRange(true, 7, 0.3, 1)).toBe(false)
    expect(updateAutoRange(true, 2, 0.02, 1)).toBe(false)
  })
})

// Bumps rock the chassis nose up and down: judged step by step, the auto gearbox used to hunt
// between ranges and pulse the wheel force by the low range ratio, throwing the vehicle about.
describe('Drivetrain auto gearbox', () => {
  const DT = 1 / 60
  const tuning = { frictionSlip: 1, lowRangeRatio: 2.6 }
  const drive = (grade: (t: number) => number, seconds: number) => {
    const dt = new Drivetrain(pickup, 2)
    let shifts = 0
    let was = false
    for (let i = 0; i < seconds / DT; i++) {
      dt.update(DEFAULT_DRIVETRAIN, 1, 1.5, grade(i * DT), DT)
      if (dt.lowRange !== was) shifts++
      was = dt.lowRange
    }
    return { shifts, low: dt.lowRange }
  }

  it('does not hunt over bumps on the flat', () => {
    expect(drive((t) => 0.45 * Math.sin(2 * Math.PI * 1.5 * t), 10).shifts).toBe(0)
  })

  it('engages once on a real climb', () => {
    expect(drive(() => 0.3, 3)).toEqual({ shifts: 1, low: true })
  })

  it('eases the wheel force instead of stepping it, and drops it at once off the throttle', () => {
    const dt = new Drivetrain(pickup, 2)
    const loads = [5000, 5000, 5000, 5000].map((load) => ({ load }))
    dt.split(4000, DEFAULT_DRIVETRAIN, loads, tuning, DT)
    expect(dt.force[2]).toBeGreaterThan(0)
    expect(dt.force[2]).toBeLessThan(2000 * 0.3)
    for (let i = 0; i < 60; i++) dt.split(4000, DEFAULT_DRIVETRAIN, loads, tuning, DT)
    expect(dt.force[2]).toBeCloseTo(2000, 0)
    dt.split(0, DEFAULT_DRIVETRAIN, loads, tuning, DT)
    expect(dt.force[2]).toBe(0)
  })
})
