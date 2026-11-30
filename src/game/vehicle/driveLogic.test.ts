import { describe, expect, it } from 'vitest'
import { computeDrive, steerToward } from './driveLogic'
import { VEHICLES } from './vehicleConfig'

const T = VEHICLES.independent.tuning

const DT = 1 / 60
/** Total force at standstill: per-wheel engine force × four wheels. */
const F = T.engineForce * 4
const drive = (throttle: number, speed: number, handbrake = false, lowRange = false) =>
  computeDrive({ throttle, steer: 0, handbrake }, speed, 0, T, DT, 4, lowRange)

describe('computeDrive', () => {
  it('handbrake cuts the engine and applies the parking brake', () => {
    expect(drive(1, 0, true)).toMatchObject({ engineForce: 0, brake: T.handbrake })
  })

  it('throttle at rest gives full engine force', () => {
    expect(drive(1, 0)).toMatchObject({ engineForce: F, brake: 0 })
  })

  it('engine force fades to zero at max speed', () => {
    expect(drive(1, T.maxSpeed).engineForce).toBe(0)
    expect(drive(1, T.maxSpeed / 2).engineForce).toBeCloseTo(F / 2)
  })

  it('back brakes while rolling forward, then reverses once stopped', () => {
    expect(drive(-1, 5)).toMatchObject({ engineForce: 0, brake: T.brake })
    expect(drive(-1, 0).engineForce).toBeCloseTo(-F * T.reverseRatio)
  })

  it('forward brakes while rolling backward', () => {
    expect(drive(1, -3)).toMatchObject({ engineForce: 0, brake: T.brake })
  })

  it('low range multiplies the force and divides the top speed', () => {
    expect(drive(1, 0, false, true).engineForce).toBeCloseTo(F * T.lowRangeRatio)
    expect(drive(1, T.maxSpeed / T.lowRangeRatio, false, true).engineForce).toBe(0)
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
    for (let i = 0; i < 120; i++) b = steerToward(1, T.maxSpeed, b, T, DT)
    expect(b).toBeCloseTo(T.maxSteer * T.highSpeedSteer)
  })
})
