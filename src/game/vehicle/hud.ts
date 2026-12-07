import type { Vec3 } from '@/game/core/math'
import { cockpitEye, type CockpitSpec } from './cockpit'

/**
 * Where the head-up display stands on a drawn dashboard, chassis space: its bottom edge's height and
 * position along the chassis, measured on the model. Without it the display stands on the steering
 * wheel's top (a dev rig has no dashboard).
 */
export interface HudAnchor {
  /** Bottom edge, height. */
  y: number
  /** Bottom edge, along the chassis (forward -Z). */
  z: number
}

/** Display width over its height: the canvas keeps the same. */
export const HUD_ASPECT = 3
/** Display width, in meters along its curve. */
export const HUD_WIDTH = 0.3
/** Clearance between the anchor and the display's bottom edge, in meters. */
export const HUD_LIFT = 0.022
/** Without an anchor: this far ahead of the steering wheel's top, in meters. */
const HUD_BEYOND_WHEEL = 0.2

/**
 * The display as the driver sees it: a strip curved around a vertical axis through the eyes, tipped
 * to face them. `radius` is its distance from the eyes, `arc` its angular width, `pitch` how far
 * below the horizon its center lies (radians, positive down), `height` its height in meters.
 */
export interface HudLayout {
  eye: Vec3
  radius: number
  arc: number
  pitch: number
  height: number
}

/** The display's layout from the driver's station, on the anchor if the model gives one. */
export const hudLayout = (c: CockpitSpec, anchor?: HudAnchor): HudLayout => {
  const eye = cockpitEye(c)
  const w = c.wheel
  // The rim's top leans forward (-Z) with the wheel's tilt.
  const bottom = anchor ?? {
    y: w.center.y + w.radius * Math.cos(w.tilt),
    z: w.center.z - w.radius * Math.sin(w.tilt) - HUD_BEYOND_WHEEL,
  }
  const height = HUD_WIDTH / HUD_ASPECT
  const ahead = eye.z - bottom.z
  const drop = eye.y - (bottom.y + HUD_LIFT)
  // The bottom edge's angle below the horizon, then the center half the height up, as seen from the eyes.
  const bottomPitch = Math.atan2(drop, ahead)
  const radius = Math.hypot(drop, ahead)
  const pitch = bottomPitch - Math.atan2(height / 2, radius)
  return { eye, radius, arc: HUD_WIDTH / radius, pitch, height }
}

/** Side panels of the extended display: width along the curve, and the gap between panels, in meters. */
export const HUD_SIDE_WIDTH = 0.2
export const HUD_GAP = 0.015
/** The extend button: its side, and its gap to the panel it stands beside, in meters. */
export const HUD_BUTTON_SIZE = 0.026
const HUD_BUTTON_GAP = 0.008

/** A panel's place on the display's curve: its center's angle from straight ahead (radians, positive right) and its angular width. */
export interface HudArc {
  center: number
  arc: number
}

/**
 * The main panel, then the side panels either side of it on the same curve: one display bent around the
 * driver. The extend button stands beside the display's top right corner (see `hudButtonAt`); `buttonLift`
 * is its center's height over the panels' center line, its top flush with theirs.
 */
export const hudArcs = (l: HudLayout): { main: HudArc; left: HudArc; right: HudArc; button: HudArc; buttonLift: number } => {
  const side = HUD_SIDE_WIDTH / l.radius
  const offset = l.arc / 2 + HUD_GAP / l.radius + side / 2
  const button = HUD_BUTTON_SIZE / l.radius
  return {
    main: { center: 0, arc: l.arc },
    left: { center: -offset, arc: side },
    right: { center: offset, arc: side },
    button: { center: l.arc / 2 + HUD_BUTTON_GAP / l.radius + button / 2, arc: button },
    buttonLift: l.height / 2 - HUD_BUTTON_SIZE / 2,
  }
}

/** The button's angle beside a right edge at `edge` (radians): the main panel's, or the right panel's once it is out. */
export const hudButtonAt = (l: HudLayout, edge: number): number => edge + (HUD_BUTTON_GAP + HUD_BUTTON_SIZE / 2) / l.radius

/** Half the display's angular width (radians), out to the extend button's far edge: main panel alone, or extended. */
export const hudHalfAngle = (l: HudLayout, extended: boolean): number => {
  const { main, right, button } = hudArcs(l)
  return hudButtonAt(l, extended ? right.center + right.arc / 2 : main.arc / 2) + button.arc / 2
}

/** Fuel cells on the display. */
export const HUD_FUEL_CELLS = 10
/** Warning lamps blink this many times a second. */
export const HUD_BLINK_HZ = 2
/** Above this speed (m/s) the vehicle counts as moving: a parking brake still on is a warning. */
export const HUD_MOVING = 0.5

/** Lamp under the fuel: dark, lit, or blinking (lit on the blink's on phase). */
const lamp = (on: boolean, warn: boolean, blinkOn: boolean): boolean => on && (!warn || blinkOn)

/** The blink's phase at `time` (seconds): on for the first half of each period. */
export const blinkOn = (time: number): boolean => Math.floor(time * HUD_BLINK_HZ * 2) % 2 === 0

export interface HudInput {
  /** m/s, signed. */
  speed: number
  /** Meters covered. */
  distance: number
  /** Liters per minute. */
  averageFlow: number
  fuelLevel: number
  fuelCapacity: number
  handbrake: boolean
  lights: boolean
  engineRunning: boolean
  /** Throttle pressed against the parking brake. */
  blockedByHandbrake: boolean
  /** Pedal pressed with the engine off. */
  blockedByEngine: boolean
  /** Seconds, for the blink. */
  time: number
}

/** What the main panel shows, rounded to what it prints: redrawn only when one of these changes. */
export interface HudReadout {
  /** km/h, unsigned. */
  speed: number
  /** Tenths of a kilometer. */
  distance: number
  /** Hundredths of a liter per minute. */
  averageFlow: number
  /** Whole liters left. */
  fuelLiters: number
  /** Lit fuel cells, 0 to `HUD_FUEL_CELLS`: a cell stays lit while any fuel is left in it. */
  fuelCells: number
  /** Lamps under the fuel: shown this frame (a warning blinks). */
  handbrake: boolean
  engineOff: boolean
  lights: boolean
}

export const hudReadout = (i: HudInput): HudReadout => {
  const blink = blinkOn(i.time)
  return {
    speed: Math.round(Math.abs(i.speed) * 3.6),
    distance: Math.floor(i.distance / 100),
    averageFlow: Math.round(i.averageFlow * 100),
    fuelLiters: Math.round(i.fuelLevel),
    fuelCells: i.fuelCapacity > 0 ? Math.max(0, Math.min(HUD_FUEL_CELLS, Math.ceil((i.fuelLevel / i.fuelCapacity) * HUD_FUEL_CELLS - 1e-9))) : 0,
    // A parking brake left on blinks once the vehicle moves or the driver pushes against it.
    handbrake: lamp(i.handbrake, i.blockedByHandbrake || Math.abs(i.speed) > HUD_MOVING, blink),
    // The engine lamp shows while it is off, and blinks when the driver asks it to pull.
    engineOff: lamp(!i.engineRunning, i.blockedByEngine, blink),
    lights: i.lights,
  }
}

/** Left panel: the engine and the driveline. */
export interface HudDriveReadout {
  /** Gear in use as printed: `R`, `F` (hydrostatic), or its number from 1. */
  gear: string
  /** Engine speed, rounded to 50 rpm. */
  rpm: number
  /** Engine speed over the governed speed, whole percent. */
  rpmShare: number
  /** Driver settings, null where the vehicle lacks the hardware. */
  allWheelDrive: boolean | null
  diffLock: boolean | null
  lowRange: boolean | null
}

export const hudDriveReadout = (
  gear: string,
  rpm: number,
  maxRpm: number,
  settings: { allWheelDrive: boolean | null; diffLock: boolean | null; lowRange: boolean | null },
): HudDriveReadout => ({
  gear,
  rpm: Math.round(rpm / 50) * 50,
  rpmShare: Math.max(0, Math.min(100, Math.round((rpm / maxRpm) * 100))),
  ...settings,
})

/** Right panel: the ground under the vehicle. */
export interface HudTerrainReadout {
  /** Whole degrees, nose up and right side up positive. */
  pitch: number
  roll: number
  /** Tire pressure, hundredths of a bar. */
  pressure: number
}

const RAD_TO_DEG = 180 / Math.PI

export const hudTerrainReadout = (pitch: number, roll: number, tirePressure: number): HudTerrainReadout => ({
  pitch: Math.round(pitch * RAD_TO_DEG),
  roll: Math.round(roll * RAD_TO_DEG),
  pressure: Math.round(tirePressure * 100),
})

/** Same printed values: no redraw. */
export const sameReadout = <T extends object>(a: T, b: T): boolean => {
  for (const k in a) if (a[k] !== b[k]) return false
  return true
}
