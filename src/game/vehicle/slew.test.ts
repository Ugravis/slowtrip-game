import { describe, expect, it } from 'vitest'
import { Slew, angleDelta, headingToward, onHouse, partOnHouse, slewControlOf, swingPoint, swingRingOf, volumeOnHouse } from './slew'
import { VEHICLES } from './vehicleConfig'
import { buildTrackDriveLayout } from './trackDriveLayout'
import type { TrackedSpec } from './vehicleConfig'

const ring = { y: 0, radius: 0.6, height: 0.17, rate: 1, accel: 0.5, brake: 2 }
const DT = 1 / 60

const run = (s: Slew, input: number, seconds: number, powered = true): void => {
  for (let t = 0; t < seconds; t += DT) s.step(input, powered, DT)
}

describe('Slew', () => {
  it('eases up to its top rate, then brakes to a stop', () => {
    const s = new Slew(ring)
    run(s, 1, 1)
    expect(s.rate).toBeCloseTo(0.5, 1)
    run(s, 1, 2)
    expect(s.rate).toBeCloseTo(1, 5)
    const before = s.angle
    run(s, 0, 3)
    expect(s.rate).toBe(0)
    // Braking from 1 rad/s at 2 rad/s² covers 0.25 rad.
    expect(s.angle - before).toBeCloseTo(0.25, 1)
  })

  it('stays still without power and wraps within ±π', () => {
    const s = new Slew(ring)
    run(s, 1, 1, false)
    expect(s.angle).toBe(0)
    run(s, -1, 10)
    expect(Math.abs(s.angle)).toBeLessThanOrEqual(Math.PI)
    expect(s.rate).toBeLessThan(0)
  })
})

describe('Slew.track', () => {
  const track = (s: Slew, target: number, seconds: number, powered = true): void => {
    for (let t = 0; t < seconds; t += DT) s.track(target, powered, DT)
  }

  it('turns toward the target and stops on it without overshoot', () => {
    const s = new Slew(ring)
    let past = 0
    for (let t = 0; t < 6; t += DT) {
      s.track(1.5, true, DT)
      past = Math.max(past, s.angle)
    }
    expect(s.angle).toBeCloseTo(1.5, 2)
    expect(s.rate).toBeCloseTo(0, 2)
    expect(past).toBeLessThan(1.5 + 0.02)
  })

  it('takes the shortest way across ±π', () => {
    const s = new Slew(ring)
    s.angle = 3
    track(s, -3, 3)
    expect(Math.abs(angleDelta(s.angle, -3))).toBeLessThan(0.01)
    expect(Math.abs(s.angle)).toBeGreaterThan(2.9)
  })

  it('holds still without power', () => {
    const s = new Slew(ring)
    track(s, 1, 2, false)
    expect(s.angle).toBe(0)
  })

  it('faces straight ahead along -Z, left positive', () => {
    expect(headingToward(0, -1)).toBeCloseTo(0, 6)
    expect(headingToward(-1, 0)).toBeCloseTo(Math.PI / 2, 6)
  })
})

describe('swingPoint', () => {
  it('turns about the axis through the pivot', () => {
    const out = { x: 0, y: 0, z: 0 }
    swingPoint(Math.PI / 2, { x: 0, y: 1, z: 0 }, out, 1)
    // A quarter turn left about (0, 1): the point 1 m ahead of the axis ends 1 m to its left.
    expect(out.x).toBeCloseTo(-1, 6)
    expect(out.y).toBe(1)
    expect(out.z).toBeCloseTo(1, 6)
    expect(swingPoint(0.7, { x: 0, y: 0, z: 1 }, out, 1).z).toBeCloseTo(1, 6)
  })
})

describe('troop carrier turret', () => {
  const spec = VEHICLES.fastTracked.spec as TrackedSpec
  const r = swingRingOf(spec)!

  it('follows the camera', () => {
    expect(slewControlOf(r)).toBe('camera')
    expect(slewControlOf(swingRingOf(VEHICLES.excavator.spec)!)).toBe('work')
  })

  it('turns the turret and its weapon only: hull, cab, engine, lamps, filler and tow points stay', () => {
    expect(spec.body.map((v) => volumeOnHouse(r, v))).toEqual([false, false, false, false, true, true])
    expect(onHouse(r, spec.cockpit!.hip.y)).toBe(false)
    expect(onHouse(r, spec.engine.center.y)).toBe(false)
    expect(onHouse(r, spec.lamps!.head.y)).toBe(false)
    expect(onHouse(r, spec.fuel.filler.y)).toBe(false)
    expect(spec.towPoints.some((t) => onHouse(r, t.mount.y))).toBe(false)
    expect(buildTrackDriveLayout(spec).some((p) => partOnHouse(r, p))).toBe(false)
  })

  it('keeps the side tow points clear over the belts', () => {
    // The belts' top run: over the drums' tops.
    const beltTop = Math.max(spec.sprocket.y + spec.sprocket.radius, spec.idler.y + spec.idler.radius)
    for (const t of spec.towPoints.filter((p) => p.label === 'left' || p.label === 'right')) expect(t.mount.y - beltTop).toBeGreaterThan(0.25)
  })
})

describe('excavator house', () => {
  const spec = VEHICLES.excavator.spec as TrackedSpec
  const r = swingRingOf(spec)!

  it('turns the deck, hood, counterweight, cab and tanks, not the car body', () => {
    expect(spec.body.map((v) => volumeOnHouse(r, v))).toEqual([false, true, true, true, true, true, true])
  })

  it('turns the pump and the upper hoses, not the travel motors', () => {
    const parts = buildTrackDriveLayout(spec)
    const house = parts.filter((p) => partOnHouse(r, p))
    expect(house.some((p) => p.layer === 'engine')).toBe(true)
    expect(parts.filter((p) => p.layer === 'engine' && !partOnHouse(r, p))).toHaveLength(2)
  })

  it('has no slewing ring on wheeled vehicles', () => {
    expect(swingRingOf(VEHICLES.solidAxle.spec)).toBeNull()
  })
})
