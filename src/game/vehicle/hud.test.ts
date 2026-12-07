import { describe, expect, it } from 'vitest'
import { cockpitEye } from './cockpit'
import {
  HUD_FUEL_CELLS,
  HUD_GAP,
  HUD_LIFT,
  HUD_BUTTON_SIZE,
  HUD_SIDE_WIDTH,
  HUD_WIDTH,
  blinkOn,
  hudArcs,
  hudButtonAt,
  hudHalfAngle,
  hudDriveReadout,
  hudLayout,
  hudReadout,
  hudTerrainReadout,
  sameReadout,
  type HudInput,
} from './hud'
import { VEHICLES } from './vehicleConfig'

const INPUT: HudInput = {
  speed: 0,
  distance: 0,
  averageFlow: 0,
  fuelLevel: 80,
  fuelCapacity: 80,
  handbrake: false,
  lights: false,
  engineRunning: true,
  blockedByHandbrake: false,
  blockedByEngine: false,
  time: 0,
}
/** A time on the blink's off phase. */
const OFF = 0.3

describe('hudLayout', () => {
  it('puts every vehicle display ahead of the eyes, below the horizon, beyond the steering wheel', () => {
    for (const [id, { spec }] of Object.entries(VEHICLES)) {
      if (!spec.cockpit) continue
      const c = spec.cockpit
      const l = hudLayout(c, spec.hud)
      const eye = cockpitEye(c)
      const wheelDistance = Math.hypot(eye.y - c.wheel.center.y, eye.z - c.wheel.center.z)
      expect(l.radius, id).toBeGreaterThan(wheelDistance)
      expect(l.pitch, id).toBeGreaterThan(0)
      expect(l.arc * l.radius, id).toBeCloseTo(HUD_WIDTH)
    }
  })

  it('stands the bottom edge just above the anchor', () => {
    const { spec } = VEHICLES.pickup
    const anchor = spec.hud!
    const l = hudLayout(spec.cockpit!, anchor)
    const bottom = l.pitch + Math.atan2(l.height / 2, l.radius)
    const y = l.eye.y - Math.sin(bottom) * l.radius
    expect(y - anchor.y).toBeCloseTo(HUD_LIFT, 3)
  })
})

describe('hudArcs', () => {
  const { spec } = VEHICLES.pickup
  const l = hudLayout(spec.cockpit!, spec.hud)
  const { main, left, right, button, buttonLift } = hudArcs(l)

  it('sets the side panels either side of the main one on the same curve, a gap apart', () => {
    expect(left.center).toBeCloseTo(-right.center)
    expect(left.arc * l.radius).toBeCloseTo(HUD_SIDE_WIDTH)
    expect((right.center - right.arc / 2 - (main.center + main.arc / 2)) * l.radius).toBeCloseTo(HUD_GAP)
  })

  it('stands the button beside the top right corner of the main panel, then of the right one', () => {
    expect(button.center - button.arc / 2).toBeGreaterThan(main.arc / 2)
    expect(button.center).toBeCloseTo(hudButtonAt(l, main.arc / 2))
    expect(hudButtonAt(l, right.center + right.arc / 2) - button.arc / 2).toBeGreaterThan(right.center + right.arc / 2)
    expect(buttonLift + HUD_BUTTON_SIZE / 2).toBeCloseTo(l.height / 2)
  })

  it('spans out to the button\'s far edge, wider once extended', () => {
    expect(hudHalfAngle(l, false)).toBeCloseTo(button.center + button.arc / 2)
    expect(hudHalfAngle(l, true)).toBeGreaterThan(right.center + right.arc / 2 + button.arc)
  })
})

describe('hudReadout', () => {
  it('rounds to what the display prints', () => {
    const r = hudReadout({ ...INPUT, speed: -10, distance: 12_345, averageFlow: 0.4267, fuelLevel: 41.6 })
    expect(r).toMatchObject({ speed: 36, distance: 123, averageFlow: 43, fuelLiters: 42, fuelCells: 6 })
  })

  it('keeps a cell lit while fuel is left in it, none on a dry tank', () => {
    expect(hudReadout(INPUT).fuelCells).toBe(HUD_FUEL_CELLS)
    expect(hudReadout({ ...INPUT, fuelLevel: 0.2 }).fuelCells).toBe(1)
    expect(hudReadout({ ...INPUT, fuelLevel: 0 }).fuelCells).toBe(0)
  })

  it('blinks the parking brake once the vehicle moves or pushes against it', () => {
    const on = { ...INPUT, handbrake: true }
    expect(hudReadout({ ...on, time: OFF }).handbrake).toBe(true)
    expect(blinkOn(OFF)).toBe(false)
    expect(hudReadout({ ...on, speed: 2, time: OFF }).handbrake).toBe(false)
    expect(hudReadout({ ...on, speed: 2 }).handbrake).toBe(true)
    expect(hudReadout({ ...on, blockedByHandbrake: true, time: OFF }).handbrake).toBe(false)
  })

  it('shows the engine lamp while it is off, blinking when the driver presses on', () => {
    expect(hudReadout(INPUT).engineOff).toBe(false)
    const off = { ...INPUT, engineRunning: false }
    expect(hudReadout({ ...off, time: OFF }).engineOff).toBe(true)
    expect(hudReadout({ ...off, blockedByEngine: true, time: OFF }).engineOff).toBe(false)
  })

  it('tells a change from noise under the rounding', () => {
    const a = hudReadout({ ...INPUT, speed: 10, distance: 1000, averageFlow: 0.3, fuelLevel: 50 })
    expect(sameReadout(a, hudReadout({ ...INPUT, speed: 10.01, distance: 1001, averageFlow: 0.301, fuelLevel: 50.1 }))).toBe(true)
    expect(sameReadout(a, hudReadout({ ...INPUT, speed: 10, distance: 1000, averageFlow: 0.3, fuelLevel: 50, lights: true }))).toBe(false)
  })
})

describe('side readouts', () => {
  it('fills the rpm bar over the governed speed', () => {
    const none = { allWheelDrive: null, diffLock: null, lowRange: null }
    expect(hudDriveReadout('2', 1510, 3000, none)).toMatchObject({ rpm: 1500, rpmShare: 50 })
    expect(hudDriveReadout('2', 4000, 3000, none)).toMatchObject({ rpmShare: 100 })
  })

  it('prints the attitude in whole degrees', () => {
    expect(hudTerrainReadout(0.1, -0.2, 1.8)).toEqual({ pitch: 6, roll: -11, pressure: 180 })
  })
})
