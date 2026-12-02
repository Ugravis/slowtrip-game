import { describe, expect, it } from 'vitest'
import { computeDrive, steerToward } from './driveLogic'
import { VEHICLES } from './vehicleConfig'

const T = VEHICLES.independent.tuning

const DT = 1 / 60
/** Total force in 1st gear at full torque: per-wheel engine force × four wheels. */
const F = T.engineForce * 4
const drive = (throttle: number, speed: number, handbrake = false, traction = 1) =>
  computeDrive({ throttle, steer: 0, handbrake }, speed, 0, T, DT, 4, traction)

describe('computeDrive', () => {
  it('handbrake cuts the engine and applies the parking brake', () => {
    expect(drive(1, 0, true)).toMatchObject({ engineForce: 0, brake: T.handbrake })
  })

  it('throttle at rest gives full engine force', () => {
    expect(drive(1, 0)).toMatchObject({ engineForce: F, brake: 0 })
  })

  it('the gearbox traction scales the engine force', () => {
    expect(drive(1, 10, false, 0).engineForce).toBe(0)
    expect(drive(0.5, 10, false, 0.4).engineForce).toBeCloseTo(F * 0.2)
  })

  it('back brakes while rolling forward, then reverses once stopped', () => {
    expect(drive(-1, 5)).toMatchObject({ engineForce: 0, brake: T.brake })
    expect(drive(-1, 0, false, T.reverseRatio).engineForce).toBeCloseTo(-F * T.reverseRatio)
  })

  it('forward brakes while rolling backward', () => {
    expect(drive(1, -3)).toMatchObject({ engineForce: 0, brake: T.brake })
  })

  it('coasting applies a light drag', () => {
    expect(drive(0.01, 5)).toMatchObject({ engineForce: 0, brake: T.coastBrake })
  })
})

describe('steerToward', () => {
  it('is rate limited', () => {
    expect(steerToward(1, 0, 0, T, DT)).toBeCloseTo(T.steerRate * DT)
  })

  it('reaches the full angle at standstill and less at speed', () => {
    let a = 0
    for (let i = 0; i < 120; i++) a = steerToward(1, 0, a, T, DT)
    expect(a).toBeCloseTo(T.maxSteer)
    let b = 0
    for (let i = 0; i < 120; i++) b = steerToward(1, T.steerFadeSpeed, b, T, DT)
    expect(b).toBeCloseTo(T.maxSteer * T.highSpeedSteer)
  })

  it('with roll stability control, never asks more than its lateral acceleration', () => {
    const rsc = { ...T, maxLateral: 2.5 }
    const settle = (speed: number, yawRate = 0): number => {
      let a = 0
      for (let i = 0; i < 240; i++) a = steerToward(1, speed, a, rsc, DT, 3.7, yawRate)
      return a
    }
    // Standing, the plain lock; at 90 km/h, v² · tan δ / L = 2.5 m/s².
    expect(settle(0)).toBeCloseTo(rsc.maxSteer)
    expect((25 * 25 * Math.tan(settle(25))) / 3.7).toBeCloseTo(2.5)
    // Already turning twice as hard: half that lock.
    expect(settle(25, 0.2)).toBeCloseTo(settle(25) / 2)
    // Without a wheel base, nothing changes.
    let c = 0
    for (let i = 0; i < 240; i++) c = steerToward(1, 25, c, rsc, DT)
    expect(c).toBeCloseTo(rsc.maxSteer * rsc.highSpeedSteer)
  })
})
