import { describe, expect, it } from 'vitest'
import { DEFAULT_DRIVETRAIN, type DrivetrainState } from './drivetrain'
import { DrivelineXray, FuelXray, XRAY_CRANK_HOLD, XRAY_FADE_IN, XRAY_FADE_OUT, XRAY_HOLD, XrayPulse } from './xray'

const DT = 1 / 60
const OFF = { on: false, progress: 0, failed: false }

const run = (seconds: number, step: () => void): void => {
  for (let t = 0; t < seconds - 1e-9; t += DT) step()
}

describe('XrayPulse', () => {
  it('fades in, holds, then fades out', () => {
    const p = new XrayPulse()
    p.show(1)
    run(XRAY_FADE_IN + DT, () => p.update(DT))
    expect(p.level).toBe(1)
    run(1 - XRAY_FADE_IN, () => p.update(DT))
    expect(p.level).toBeLessThan(1)
    run(XRAY_FADE_OUT, () => p.update(DT))
    expect(p.level).toBe(0)
  })
})

describe('DrivelineXray', () => {
  it('shows the engine while it cranks, red or not, and for a while after', () => {
    const x = new DrivelineXray()
    x.update(DT, OFF, null)
    expect(x.engine.level).toBe(0)
    run(0.5, () => x.update(DT, { on: false, progress: 0.5, failed: false }, null))
    expect(x.engine.level).toBe(1)
    // Crank failed, key still held: still shown.
    run(2, () => x.update(DT, { on: false, progress: 0, failed: true }, null))
    expect(x.engine.level).toBe(1)
    run(XRAY_CRANK_HOLD + XRAY_FADE_OUT + DT, () => x.update(DT, OFF, null))
    expect(x.engine.level).toBe(0)
  })

  it('shows the engine as it catches, then hides it while it runs', () => {
    const x = new DrivelineXray()
    const running = { on: true, progress: 0, failed: false }
    x.update(DT, running, null)
    run(XRAY_HOLD - DT, () => x.update(DT, running, null))
    expect(x.engine.level).toBe(1)
    run(XRAY_FADE_OUT + 2 * DT, () => x.update(DT, running, null))
    expect(x.engine.level).toBe(0)
  })

  it('shows the engine briefly as it stops', () => {
    const x = new DrivelineXray()
    const running = { on: true, progress: 0, failed: false }
    run(XRAY_HOLD + XRAY_FADE_OUT + DT, () => x.update(DT, running, null))
    expect(x.engine.level).toBe(0)
    run(0.5, () => x.update(DT, OFF, null))
    expect(x.engine.level).toBe(1)
    run(XRAY_HOLD + XRAY_FADE_OUT, () => x.update(DT, OFF, null))
    expect(x.engine.level).toBe(0)
  })

  it('shows the parts each setting changes, not on the first settings seen', () => {
    const x = new DrivelineXray()
    const step = (d: DrivetrainState) => x.update(DT, OFF, d)
    run(0.5, () => step(DEFAULT_DRIVETRAIN))
    expect(x.drive).toBe(0)
    run(0.5, () => step({ ...DEFAULT_DRIVETRAIN, lowRange: true }))
    expect([x.propshafts, x.axle(true), x.transferCase]).toEqual([0, 0, 1])
    const lock = new DrivelineXray()
    lock.update(DT, OFF, DEFAULT_DRIVETRAIN)
    run(0.5, () => lock.update(DT, OFF, { ...DEFAULT_DRIVETRAIN, diffLock: true }))
    expect([lock.propshafts, lock.axle(true), lock.axle(false), lock.transferCase]).toEqual([0, 1, 0, 0])
    const awd = new DrivelineXray()
    awd.update(DT, OFF, DEFAULT_DRIVETRAIN)
    run(0.5, () => awd.update(DT, OFF, { ...DEFAULT_DRIVETRAIN, allWheelDrive: true }))
    expect([awd.propshafts, awd.axle(false), awd.transferCase]).toEqual([1, 1, 1])
  })
})

describe('FuelXray', () => {
  it('shows while fuel is pumped in, not for the first reading', () => {
    const x = new FuelXray()
    x.step(DT, 40)
    run(0.5, () => x.step(DT, 40))
    expect(x.level).toBe(0)
    let liters = 40
    run(0.5, () => x.step(DT, (liters += 0.1)))
    expect(x.level).toBe(1)
    run(XRAY_HOLD + XRAY_FADE_OUT + DT, () => x.step(DT, liters))
    expect(x.level).toBe(0)
  })
})
