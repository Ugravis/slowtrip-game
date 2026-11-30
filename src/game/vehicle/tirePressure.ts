import { clamp } from '@/game/core/math'

/** Pressure range the driver can set, in bar. */
export const MIN_PRESSURE = 0.6
export const MAX_PRESSURE = 3
/** Road pressure: the tuning's grip and the specs' tire stiffness are given at it. */
export const NOMINAL_PRESSURE = 2.4

export interface PressurePreset {
  label: string
  pressure: number
  hint: string
}

/** Ground types and the pressure that suits them, hardest ground first. */
export const PRESSURE_PRESETS: readonly PressurePreset[] = [
  { label: 'Road', pressure: 2.4, hint: 'Asphalt: precise steering, least rolling drag' },
  { label: 'Gravel', pressure: 1.8, hint: 'Tracks and gravel: a bit more grip and comfort' },
  { label: 'Mud', pressure: 1.3, hint: 'Mud: wider footprint, more traction' },
  { label: 'Rock', pressure: 1.1, hint: 'Rock crawling: the tread wraps around edges' },
  { label: 'Sand', pressure: 0.9, hint: 'Soft sand: most grip, but slow and vague, drive gently' },
]

/** Central tire inflation rates, in bar per second: air leaves faster than the compressor puts it back. */
const DEFLATE_RATE = 0.6
const INFLATE_RATE = 0.3

/** Moves the actual pressure toward the driver's target at the inflation system's rate. */
export const approachPressure = (current: number, target: number, dt: number): number => {
  const goal = clamp(target, MIN_PRESSURE, MAX_PRESSURE)
  return goal < current ? Math.max(goal, current - DEFLATE_RATE * dt) : Math.min(goal, current + INFLATE_RATE * dt)
}

/** Carcass stiffness as an equivalent pressure: a deflated tire still carries some load. */
const CARCASS_PRESSURE = 0.6
/** Rolling resistance coefficient at road pressure (drag force / load): already in the tuning's coast drag. */
export const ROAD_ROLLING = 0.012
/** Grip gained at the lowest pressure (larger footprint), lost at the highest (crowned tread). */
const LOW_GRIP_GAIN = 0.35
const HIGH_GRIP_LOSS = 0.1
/** Lateral response lost at the lowest pressure: soft sidewalls let the tread lag behind the rim. */
const LOW_SIDE_LOSS = 0.2
/** Tire deflection at road pressure under the static load, in meters (tires without a modeled spring). */
const NOMINAL_DEFLECTION = 0.03

/** How the inflation pressure changes a tire, relative to road pressure. */
export interface TireEffect {
  /** Vertical stiffness multiplier. */
  stiffness: number
  /** Friction circle multiplier. */
  grip: number
  /** Lateral grip multiplier, at most 1. */
  side: number
  /** Rolling resistance added to road pressure's (drag force / load): 0 at road pressure and above. */
  rolling: number
  /** Static deflection under the nominal load, in meters. */
  deflection: number
}

export const tireEffect = (pressure: number): TireEffect => {
  const p = clamp(pressure, MIN_PRESSURE, MAX_PRESSURE)
  const stiffness = (p + CARCASS_PRESSURE) / (NOMINAL_PRESSURE + CARCASS_PRESSURE)
  const soft = clamp((NOMINAL_PRESSURE - p) / (NOMINAL_PRESSURE - MIN_PRESSURE), 0, 1)
  const hard = clamp((p - NOMINAL_PRESSURE) / (MAX_PRESSURE - NOMINAL_PRESSURE), 0, 1)
  return {
    stiffness,
    grip: 1 + LOW_GRIP_GAIN * soft - HIGH_GRIP_LOSS * hard,
    side: 1 - LOW_SIDE_LOSS * soft,
    // Rolling losses grow with the flexing of the carcass, about the square of the deflection.
    rolling: Math.max(0, ROAD_ROLLING / (stiffness * stiffness) - ROAD_ROLLING),
    deflection: NOMINAL_DEFLECTION / stiffness,
  }
}

/** Road-pressure tire, for callers that do not model inflation. */
export const NOMINAL_TIRE: TireEffect = tireEffect(NOMINAL_PRESSURE)
