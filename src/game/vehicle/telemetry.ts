import { lerp, type Vec3 } from '@/game/core/math'
import { attitudeOf } from './attitude'
import { NOMINAL_PRESSURE } from './tirePressure'
import type { VehicleSim } from './types'
import { totalMass, type VehicleId } from './vehicleConfig'

const G = 9.81
/** Largest fleet vehicle: five axles. */
const MAX_AXLES = 5

export interface WheelTelemetry {
  /** Vertical load, in N. */
  load: number
  /** Load relative to the static share (total weight / wheel count): 1 = level and at rest. */
  loadRatio: number
  /** 0 full droop, 0.5 rest, 1 full bump. */
  travel: number
  inContact: boolean
  steer: number
}

/** Readouts of the active vehicle, written each physics step and polled by the HUD. */
export interface VehicleTelemetry {
  id: VehicleId | null
  name: string
  /** Chassis position, world space. */
  position: Vec3
  /** Forward speed, in m/s. */
  speed: number
  /** Chassis attitude, in radians: nose up and right side up are positive. */
  pitch: number
  roll: number
  /** Axle articulation, front to back, in radians: positive left side up. Only `axleCount` are live. */
  articulation: number[]
  axleCount: number
  /** Axle by axle from the front, left then right; only `axleCount * 2` are live. */
  wheels: WheelTelemetry[]
  /** Throttle pressed while the parking brake holds the vehicle. */
  blockedByHandbrake: boolean
  /** Low range in use, whoever chose it (driver or auto gearbox). */
  lowRange: boolean
  /** Actual tire pressure, in bar (may still be moving toward the driver's target). */
  tirePressure: number
}

export const createTelemetry = (): VehicleTelemetry => ({
  id: null,
  name: '',
  position: { x: 0, y: 0, z: 0 },
  speed: 0,
  pitch: 0,
  roll: 0,
  articulation: Array.from({ length: MAX_AXLES }, () => 0),
  axleCount: 2,
  wheels: Array.from({ length: MAX_AXLES * 2 }, () => ({ load: 0, loadRatio: 0, travel: 0.5, inContact: false, steer: 0 })),
  blockedByHandbrake: false,
  lowRange: false,
  tirePressure: NOMINAL_PRESSURE,
})

export const writeTelemetry = (
  t: VehicleTelemetry,
  id: VehicleId,
  sim: VehicleSim,
  blockedByHandbrake: boolean,
): void => {
  const staticLoad = (totalMass(sim.spec) * G) / sim.wheels.length
  const att = attitudeOf(sim.chassis.rotation())
  t.id = id
  t.name = sim.spec.name
  const p = sim.chassis.translation()
  t.position.x = p.x
  t.position.y = p.y
  t.position.z = p.z
  t.speed = sim.forwardSpeed()
  t.pitch = att.pitch
  t.roll = att.roll
  t.axleCount = sim.articulation.length
  sim.articulation.forEach((a, i) => (t.articulation[i] = a))
  t.blockedByHandbrake = blockedByHandbrake
  t.lowRange = sim.drivetrain.lowRange
  t.tirePressure = sim.tirePressure
  sim.wheelStates.forEach((s, i) => {
    const w = t.wheels[i]
    if (!w) return
    w.load = s.load
    w.loadRatio = s.load / staticLoad
    w.travel = s.travel
    w.inContact = s.inContact
    w.steer = s.steer
  })
}

type Rgb = [number, number, number]
const AIRBORNE: Rgb = [0.45, 0.45, 0.48]
const LIGHT: Rgb = [0.23, 0.48, 0.85]
const NOMINAL: Rgb = [0.24, 0.71, 0.29]
const HEAVY: Rgb = [0.95, 0.75, 0.15]
const OVERLOAD: Rgb = [0.9, 0.2, 0.15]

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

/** Load color scale shared by the HUD and the 3D tires: blue light, green nominal, yellow then red overloaded. */
export const loadColor = (ratio: number, inContact: boolean): Rgb => {
  if (!inContact) return AIRBORNE
  if (ratio <= 1) return mix(LIGHT, NOMINAL, Math.max(0, ratio))
  if (ratio <= 1.5) return mix(NOMINAL, HEAVY, (ratio - 1) / 0.5)
  return mix(HEAVY, OVERLOAD, Math.min(1, (ratio - 1.5) / 0.5))
}

export const rgbToCss = ([r, g, b]: Rgb): string =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`
