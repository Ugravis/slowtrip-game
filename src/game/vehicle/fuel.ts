import { clamp, type Vec3 } from '@/game/core/math'
import { torqueFactor, type GearboxSpec } from './gearbox'
import { MIN_PRESSURE, NOMINAL_PRESSURE, ROAD_ROLLING, tireEffect } from './tirePressure'
import type { VehicleSim } from './types'
import { bodyBounds, totalMass, type VehicleSpec } from './vehicleConfig'

/** Fuel tank shell, in chassis space. Rendering only; `FuelSpec.capacity` is the usable volume. */
export interface TankVolume {
  /** `cylinder` lies along the chassis Z axis (saddle tank): `size.x` is its diameter, `size.z` its length. */
  shape: 'box' | 'cylinder'
  center: Vec3
  /** Full extents, in meters. */
  size: Vec3
}

/** Fuel system of a vehicle (fixed hardware). Flows are real-world figures, in liters per hour. */
export interface FuelSpec {
  /** Usable volume, in liters: a little under the shells' volume (walls, expansion space). */
  capacity: number
  /** Consumption at idle, engine warm, nothing engaged. */
  idleFlow: number
  /** Consumption at full throttle on the torque plateau's end (peak power). */
  fullFlow: number
  /** Most the filler neck takes, in liters per minute. */
  fillRate: number
  tanks: TankVolume[]
  /** Filler cap in chassis space: the pump hose must reach it. */
  filler: Vec3
}

/**
 * Game time runs this much faster than real time for fuel: a tank lasts minutes of driving
 * instead of hours. The debug panel scales it further (see `FuelLoad.scale`).
 */
export const FUEL_TIME_SCALE = 5
/** Refueling runs this much faster than a real pump: a car fills in about 15 s. */
export const REFUEL_TIME_SCALE = 5
/** Longest fill from empty, in seconds: big tanks get a faster flow so the player never waits longer. */
export const MAX_FILL_TIME = 20

/** Specific fuel consumption, liters per kWh at the crankshaft (about 30 % efficiency). */
const SFC = 0.3
const AIR_DENSITY = 1.2
/** Drag coefficient of the boxy fleet, applied to the body's frontal box. */
const DRAG_COEFFICIENT = 0.4
const G = 9.81
/**
 * Extra consumption of the driver's options, added up, on what the engine pulls (idle excluded).
 * Deliberately heavy, as in off-road sims: engaging them is a trade between getting through and
 * running dry. All three together nearly double the draw.
 */
const ALL_WHEEL_DRIVE_EXTRA = 0.35
const DIFF_LOCK_EXTRA = 0.25
const LOW_RANGE_EXTRA = 0.3
/** Extra at the lowest tire pressure, easing to 0 at road pressure: aired-down tires drag. */
const SOFT_TIRE_EXTRA = 0.2
/** The gauge's draw readout refreshes this often, in seconds, like a dashboard display. */
const FLOW_DISPLAY_PERIOD = 1

/** What the engine does this step: everything fuel use depends on. */
export interface FuelLoad {
  /** Engine turning: driver seated and fuel left. */
  running: boolean
  rpm: number
  /** Accelerator in the gear's direction, 0 to 1 (braking pedal counts as 0). */
  throttle: number
  /** Ground speed, in m/s. */
  speed: number
  allWheelDrive: boolean
  diffLock: boolean
  lowRange: boolean
  /** Actual tire pressure, in bar. */
  tirePressure: number
  /** Total vehicle mass, in kg. */
  mass: number
  /** Drag area (frontal area times drag coefficient), in m². */
  dragArea: number
}

/** Drag area of a body whose frontal box is `width` × `height` meters. */
export const dragAreaOf = (width: number, height: number): number => DRAG_COEFFICIENT * width * height

/**
 * Real-time fuel flow, in liters per hour.
 * - Idle: friction and pumping losses, rising with the engine speed.
 * - Engine output: throttle × torque curve × engine speed, up to `fullFlow` at peak power;
 * - Options: all-wheel drive, diff lock, low range and soft tires add to the engine and drag
 *   share; idle stays as is, so a vehicle standing still burns the same whatever is engaged.
 * - Speed and tires: the simulation has no air drag, and rolling drag is only partly in the
 *   throttle the driver needs; both are added as the engine output they would take.
 */
export const fuelFlow = (spec: FuelSpec, gearbox: GearboxSpec, load: FuelLoad): number => {
  if (!load.running) return 0
  const rpmShare = load.rpm / gearbox.idleRpm
  const idle = spec.idleFlow * rpmShare
  const power = clamp(load.throttle, 0, 1) * torqueFactor(load.rpm, gearbox) * clamp(load.rpm / gearbox.peakRpm, 0, 1)
  // Output share above idle, scaled so that full power uses exactly `fullFlow`.
  const atPeakIdle = (spec.idleFlow * gearbox.peakRpm) / gearbox.idleRpm
  const engine = Math.max(0, spec.fullFlow - atPeakIdle) * power
  const v = Math.abs(load.speed)
  const rolling = (ROAD_ROLLING + tireEffect(load.tirePressure).rolling) * load.mass * G * v
  const aero = 0.5 * AIR_DENSITY * load.dragArea * v * v * v
  const resist = ((rolling + aero) / 1000) * SFC
  return idle + Math.min(engine + resist, Math.max(0, spec.fullFlow - idle)) * optionFactor(load)
}

/** Consumption multiplier of the options in use: 1 plus each engaged option's extra. */
export const optionFactor = (load: Pick<FuelLoad, 'allWheelDrive' | 'diffLock' | 'lowRange' | 'tirePressure'>): number => {
  const soft = clamp((NOMINAL_PRESSURE - load.tirePressure) / (NOMINAL_PRESSURE - MIN_PRESSURE), 0, 1)
  return (
    1 +
    (load.allWheelDrive ? ALL_WHEEL_DRIVE_EXTRA : 0) +
    (load.diffLock ? DIFF_LOCK_EXTRA : 0) +
    (load.lowRange ? LOW_RANGE_EXTRA : 0) +
    SOFT_TIRE_EXTRA * soft
  )
}

/** One vehicle's fuel: what is left, and what the engine draws right now. */
export class FuelTank {
  level: number
  /** Current draw, in game liters per minute (time scales applied). */
  flow = 0
  /** Average draw over the last `FLOW_DISPLAY_PERIOD`, refreshed once per period: what the gauge shows. */
  shownFlow = 0
  /** Liters burned since the game began: unlike the level, a refill leaves it be. */
  burned = 0
  /** Liters pumped in since the game began. */
  refueled = 0
  private windowBurned = 0
  private windowTime = 0

  constructor(readonly spec: FuelSpec) {
    this.level = spec.capacity
  }

  get empty(): boolean {
    return this.level <= 0
  }

  get full(): boolean {
    return this.level >= this.spec.capacity
  }

  /** Burns fuel for `dt` seconds at `realFlow` liters per hour, `scale` times the game's fuel time scale. */
  consume(realFlow: number, dt: number, scale = 1): void {
    const perSecond = (realFlow * FUEL_TIME_SCALE * scale) / 3600
    this.flow = perSecond * 60
    this.windowBurned += perSecond * dt
    this.windowTime += dt
    if (this.windowTime >= FLOW_DISPLAY_PERIOD) {
      this.shownFlow = (this.windowBurned / this.windowTime) * 60
      this.windowBurned = 0
      this.windowTime = 0
    }
    const burn = Math.min(this.level, perSecond * dt)
    this.level -= burn
    this.burned += burn
  }

  /**
   * Adds fuel for `dt` seconds at `pumpRate` liters per minute, capped by the filler neck, but never
   * slower than a full tank in `MAX_FILL_TIME`. Returns the liters added.
   */
  refill(pumpRate: number, dt: number): number {
    const rate = Math.max((Math.min(pumpRate, this.spec.fillRate) * REFUEL_TIME_SCALE) / 60, this.spec.capacity / MAX_FILL_TIME)
    const added = Math.min(rate * dt, this.spec.capacity - this.level)
    this.level += added
    this.refueled += added
    return added
  }

  /** A new game: nothing burned nor pumped yet. */
  resetTotals(): void {
    this.burned = 0
    this.refueled = 0
  }

  /** Debug: sets the level as a share of the capacity. */
  setShare(share: number): void {
    this.level = clamp(share, 0, 1) * this.spec.capacity
  }
}

const dragAreas = new WeakMap<VehicleSpec, number>()

/** Drag area of a vehicle's body, from its frontal box (cached per spec). */
const vehicleDragArea = (spec: VehicleSpec): number => {
  let a = dragAreas.get(spec)
  if (a === undefined) {
    const { min, max } = bodyBounds(spec)
    a = dragAreaOf(max.x - min.x, max.y - min.y)
    dragAreas.set(spec, a)
  }
  return a
}

/**
 * One physics step of fuel use for a stepped vehicle: reads its engine and drivetrain as of
 * this step. `running` is whether the engine turns (driver seated, fuel left).
 */
export const burnFuel = (tank: FuelTank, sim: VehicleSim, running: boolean, dt: number, scale = 1): void => {
  const { drivetrain, spec } = sim
  const effective = drivetrain.effectiveState
  const flow = fuelFlow(spec.fuel, spec.gearbox, {
    running,
    rpm: drivetrain.gearbox.rpm,
    throttle: drivetrain.gearbox.throttle,
    speed: sim.forwardSpeed(),
    allWheelDrive: effective.allWheelDrive,
    diffLock: effective.diffLock,
    lowRange: effective.lowRange,
    tirePressure: sim.tirePressure,
    mass: totalMass(spec) + sim.payloadMass,
    dragArea: vehicleDragArea(spec),
  })
  tank.consume(flow, dt, scale)
}
