import { describe, expect, it } from 'vitest'
import { BOTTOM_OUT, DAMAGE_PER_ENERGY, DEFAULT_CAPACITY, FAILING_DAMAGE, KNOCK, LAST_CHANCE_TIME, MAX_HIT, SMALL_HIT_ENERGY, VehicleDamage } from './damage'

describe('VehicleDamage', () => {
  it('grows with crash energy, in points shared by every vehicle, capped at its capacity', () => {
    const light = new VehicleDamage()
    const tough = new VehicleDamage(DEFAULT_CAPACITY * 2)
    light.hit(SMALL_HIT_ENERGY)
    tough.hit(SMALL_HIT_ENERGY)
    // A small hit counts half.
    expect(light.points).toBeCloseTo((SMALL_HIT_ENERGY / 2) * DAMAGE_PER_ENERGY, -1)
    expect(tough.points).toBeCloseTo(light.points)
    expect(tough.level).toBeCloseTo(light.level / 2)
    for (let i = 0; i < 10; i++) {
      light.hit(1000)
      light.tick(LAST_CHANCE_TIME)
    }
    expect(light.level).toBe(1)
    expect(light.broken).toBe(true)
  })

  it('counts knocks above the threshold once per contact, capped', () => {
    const d = new VehicleDamage()
    d.knock(KNOCK.speed - 0.1)
    expect(d.level).toBe(0)
    d.knock(KNOCK.speed + 1)
    const once = d.level
    expect(once).toBeGreaterThan(0)
    d.knock(KNOCK.speed + 1)
    expect(d.level).toBe(once)
    d.knock(0)
    d.knock(100)
    expect(d.points - once * d.capacity).toBeLessThanOrEqual(KNOCK.max)
  })

  it('ignores hits while settling after a spawn', () => {
    const d = new VehicleDamage()
    d.settle()
    d.hit(1000)
    expect(d.level).toBe(0)
    for (let t = 0; t < 3.1; t += 0.1) d.tick(0.1)
    d.hit(1000)
    expect(d.level).toBeGreaterThan(0)
  })

  it('stops a breaking hit at the last chance, the next one breaks', () => {
    const d = new VehicleDamage()
    d.setShare(0.8)
    d.hit(1000)
    expect(d.points).toBeCloseTo(d.capacity - 1)
    expect(d.broken).toBe(false)
    // The same accident's next hits, a step later, do not finish it off.
    d.tick(1 / 60)
    d.hit(1000)
    d.bottomOut(100, 'independent')
    expect(d.broken).toBe(false)
    d.tick(LAST_CHANCE_TIME)
    // Knocks never do.
    for (let i = 0; i < 20; i++) {
      d.knock(100)
      d.knock(0)
    }
    expect(d.points).toBeCloseTo(d.capacity - 1)
    d.hit(1000)
    expect(d.broken).toBe(true)
  })

  it('never takes more than MAX_HIT from one hit', () => {
    const d = new VehicleDamage()
    d.hit(1e6)
    expect(d.points).toBeLessThanOrEqual(MAX_HIT)
    expect(d.points).toBeGreaterThan(MAX_HIT * 0.99)
  })

  it('ignores ordinary bottoming out, counts abuse once per landing', () => {
    const d = new VehicleDamage()
    const { speed } = BOTTOM_OUT.independent
    d.bottomOut(speed - 0.5, 'independent')
    expect(d.level).toBe(0)
    d.bottomOut(speed + 3, 'independent')
    const once = d.level
    expect(once).toBeGreaterThan(0)
    // Still on the stops the next steps: no extra damage.
    d.bottomOut(speed + 2, 'independent')
    expect(d.level).toBe(once)
    d.bottomOut(0, 'independent')
    d.bottomOut(speed + 3, 'independent')
    expect(d.level).toBeCloseTo(once * 2, 5)
    // The solid axle's threshold is higher.
    const solid = new VehicleDamage()
    solid.bottomOut(speed + 1, 'solidAxle')
    expect(solid.level).toBe(0)
  })

  it('keeps full power and never stalls below the failing threshold', () => {
    const d = new VehicleDamage()
    d.setShare(FAILING_DAMAGE - 0.01)
    expect(d.power).toBe(1)
    for (let i = 0; i < 1000; i++) expect(d.stalls(true, 1 / 60, 0)).toBe(false)
  })

  it('loses power and stalls more often as it nears breaking', () => {
    const d = new VehicleDamage()
    d.setShare(0.85)
    const lowRate = d.stallRate
    const lowPower = d.power
    d.setShare(0.98)
    expect(d.stallRate).toBeGreaterThan(lowRate)
    expect(d.power).toBeLessThan(lowPower)
    expect(lowPower).toBeLessThan(1)
  })

  it('does not stall in the grace period after a start, then stalls on an unlucky roll', () => {
    const d = new VehicleDamage()
    d.setShare(0.95)
    const dt = 1 / 60
    for (let t = 0; t < 1.9; t += dt) expect(d.stalls(true, dt, 0)).toBe(false)
    let stalled = false
    for (let t = 0; t < 0.5 && !stalled; t += dt) stalled = d.stalls(true, dt, 0)
    expect(stalled).toBe(true)
    // Engine off resets the grace period.
    d.stalls(false, dt, 0)
    expect(d.stalls(true, dt, 0)).toBe(false)
    // A lucky roll never stalls.
    for (let i = 0; i < 300; i++) expect(d.stalls(true, dt, 0.999)).toBe(false)
  })

  it('repairs back to intact', () => {
    const d = new VehicleDamage()
    d.setShare(1)
    d.repair()
    expect(d.level).toBe(0)
    expect(d.broken).toBe(false)
  })
})
