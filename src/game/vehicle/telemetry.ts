import { lerp, type Vec3 } from '@/game/core/math'
import { attitudeOf } from './attitude'
import type { DriveLimit } from './drivetrain'
import type { FuelTank } from './fuel'
import { NOMINAL_PRESSURE } from './tirePressure'
import type { VehicleSim } from './types'
import { totalMass, type VehicleId } from './vehicleConfig'

const G = 9.81
/** Largest fleet vehicle: five axles. */
const MAX_AXLES = 5

export interface WheelTelemetry {
  /** Vertical load, in N. */
  load: number
  /** Load relative to the static share (total weight, load included / wheel count): 1 = level and at rest. */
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
  /** Low range in use (driver's choice, on vehicles with a transfer case). */
  lowRange: boolean
  /** Engine speed, in rpm. */
  rpm: number
  /** Gear in use: forward index from 0, or `REVERSE`. */
  gear: number
  /** Engine load, 0 to 1 (see `Drivetrain.load`). */
  engineLoad: number
  /** What holds the vehicle back, if anything: tire grip or engine power. */
  driveLimit: DriveLimit
  /** Actual tire pressure, in bar (may still be moving toward the driver's target). */
  tirePressure: number
  /** Engine turning: started by the driver, still seated, fuel left. */
  engineRunning: boolean
  /** Ignition cranking progress, 0 to 1 (0 when the key is not held). */
  crank: number
  /** Pedal pressed while the engine is off. */
  blockedByEngine: boolean
  /** Fuel left and tank capacity, in liters. */
  fuelLevel: number
  fuelCapacity: number
  /** Current fuel draw, in game liters per minute. */
  fuelFlow: number
  /** The last crank failed to start the engine (dry tank, broken engine), key still held. */
  crankFailed: boolean
  /** Damage, 0 (intact) to 1 (engine broken). */
  damage: number
  /** Damage capacity of the active vehicle, in points (`damage` is a share of it). */
  damageCapacity: number
  /** Hits taken by the active vehicle so far, and what the last one cost, in points. */
  damageHits: number
  lastDamage: number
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
  rpm: 0,
  gear: 0,
  engineLoad: 0,
  driveLimit: null,
  tirePressure: NOMINAL_PRESSURE,
  engineRunning: false,
  crank: 0,
  blockedByEngine: false,
  fuelLevel: 0,
  fuelCapacity: 1,
  fuelFlow: 0,
  crankFailed: false,
  damage: 0,
  damageCapacity: 1,
  damageHits: 0,
  lastDamage: 0,
})

export const writeTelemetry = (
  t: VehicleTelemetry,
  id: VehicleId,
  sim: VehicleSim,
  blockedByHandbrake: boolean,
  fuel: FuelTank,
  engineRunning: boolean,
): void => {
  // The load on board counts: a loaded vehicle at rest reads level, not overloaded.
  const staticLoad = ((totalMass(sim.spec) + sim.payloadMass) * G) / sim.wheels.length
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
  t.rpm = sim.drivetrain.gearbox.rpm
  t.gear = sim.drivetrain.gearbox.gear
  t.engineLoad = sim.drivetrain.load
  t.driveLimit = sim.drivetrain.limit
  t.tirePressure = sim.tirePressure
  t.engineRunning = engineRunning
  t.fuelLevel = fuel.level
  t.fuelCapacity = fuel.spec.capacity
  t.fuelFlow = fuel.shownFlow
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
