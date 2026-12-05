import type { Vec3 } from '@/game/core/math'
import { frameRails } from './drivelineLayout'
import type { TrackedSpec } from './vehicleConfig'

/**
 * Where a tracked vehicle's drive components sit, chassis space, as the game and the blueprint draw them.
 * Hydrostatic: a tandem pump on the engine (one section per track), a pair of hoses along each rail to
 * the travel motor in each sprocket's hub. Mechanical: the gearbox behind the engine, the propshaft to
 * the steering differential between the sprockets, its steering brakes, cross shafts to the final drives.
 */
export type TrackDrivePart =
  | { shape: 'box'; layer: TrackDriveLayer; center: Vec3; size: Vec3 }
  | { shape: 'rod'; layer: TrackDriveLayer; from: Vec3; to: Vec3; radius: number }
  | { shape: 'cylinder'; layer: TrackDriveLayer; axis: 'x' | 'z'; center: Vec3; radius: number; length: number }

export type TrackDriveLayer = 'hydraulic' | 'gearbox' | 'propshaft' | 'differential' | 'halfShaft'

/** Tandem pump: radius and length (both sections), and its hoses' radius and spacing. */
const PUMP_RADIUS = 0.15
const PUMP_LENGTH = 0.45
const HOSE_RADIUS = 0.025
const HOSE_GAP = 0.06
/** Hoses run this far inboard of the rails, just above the frame's bottom. */
const HOSE_X = 0.3
const HOSE_LIFT = 0.04
/** Travel motor (in the sprocket's hub, inboard) and final drive: radius and length. */
const HUB_RADIUS = 0.18
const HUB_LENGTH = 0.24
/** Gap between the belt's inner edge and the motor or final drive. */
const HUB_GAP = 0.04
/** Gearbox behind the engine, and the steering differential between the sprockets. */
const GEARBOX: Vec3 = { x: 0.55, y: 0.5, z: 0.6 }
const STEER_DIFF: Vec3 = { x: 0.8, y: 0.45, z: 0.5 }
const PROP_RADIUS = 0.04
const SHAFT_RADIUS = 0.035
/** Steering brake drums on the cross shafts, beside the differential. */
const BRAKE_RADIUS = 0.2
const BRAKE_LENGTH = 0.08

export const buildTrackDriveLayout = (spec: TrackedSpec): TrackDrivePart[] => {
  const parts: TrackDrivePart[] = []
  const { center: e, size } = spec.engine
  const s = spec.sprocket
  // The engine's face toward the sprockets, along z.
  const dir = Math.sign(s.z - e.z) || 1
  const face = e.z + (dir * size.z) / 2
  // The motor or final drive, inboard of each belt on the sprocket's axis.
  const hubX = spec.track / 2 - spec.wheelWidth / 2 - HUB_GAP - HUB_LENGTH / 2
  const hub = (side: number): Vec3 => ({ x: side * hubX, y: s.y, z: s.z })
  if (spec.transmission.kind === 'hydrostatic') {
    // The pump faces the middle of the vehicle (the sprockets lie past the engine when it sits at the back).
    const toward = Math.sign(-e.z) || 1
    const pump: Vec3 = { x: e.x, y: e.y - size.y / 4, z: e.z + (toward * (size.z + PUMP_LENGTH)) / 2 }
    parts.push({ shape: 'cylinder', layer: 'hydraulic', axis: 'z', center: pump, radius: PUMP_RADIUS, length: PUMP_LENGTH })
    const y = frameRails(spec).bottom + HOSE_LIFT
    for (const side of [-1, 1]) {
      parts.push({ shape: 'cylinder', layer: 'hydraulic', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
      for (const k of [-1, 1]) {
        const x = side * HOSE_X + (k * HOSE_GAP) / 2
        // Out of the pump's end, across at its height, down through the deck to the frame, along it.
        const z = pump.z + (toward * (PUMP_LENGTH / 2 + HOSE_GAP)) + k * HOSE_GAP
        const out: Vec3 = { x: pump.x, y: pump.y, z }
        const across: Vec3 = { x, y: pump.y, z }
        const down: Vec3 = { x, y, z }
        const back: Vec3 = { x, y, z: s.z - Math.sign(s.z - z) * 0.3 }
        const motor: Vec3 = { x: side * (hubX - HUB_LENGTH / 2), y: s.y + (k * HOSE_GAP) / 2, z: s.z }
        for (const [a, b] of [
          [out, across],
          [across, down],
          [down, back],
          [back, motor],
        ] as const)
          parts.push({ shape: 'rod', layer: 'hydraulic', from: a, to: b, radius: HOSE_RADIUS })
      }
    }
    return parts
  }
  const box: Vec3 = { x: e.x, y: e.y - (size.y - GEARBOX.y) / 2, z: face + (dir * GEARBOX.z) / 2 }
  parts.push({ shape: 'box', layer: 'gearbox', center: box, size: GEARBOX })
  const diff: Vec3 = { x: 0, y: s.y, z: s.z }
  parts.push({ shape: 'box', layer: 'differential', center: diff, size: STEER_DIFF })
  // Propshaft from the gearbox's output, low on its back, to the differential's input pinion.
  const output: Vec3 = { x: box.x, y: box.y - GEARBOX.y / 4, z: box.z + (dir * GEARBOX.z) / 2 }
  const input: Vec3 = { x: Math.max(-0.2, Math.min(0.2, e.x)), y: s.y, z: s.z - (dir * STEER_DIFF.z) / 2 }
  parts.push({ shape: 'rod', layer: 'propshaft', from: output, to: input, radius: PROP_RADIUS })
  for (const side of [-1, 1]) {
    const inner = (side * STEER_DIFF.x) / 2
    parts.push({ shape: 'cylinder', layer: 'differential', axis: 'x', center: { x: inner + (side * BRAKE_LENGTH) / 2, y: s.y, z: s.z }, radius: BRAKE_RADIUS, length: BRAKE_LENGTH })
    parts.push({ shape: 'rod', layer: 'halfShaft', from: { x: inner, y: s.y, z: s.z }, to: hub(side), radius: SHAFT_RADIUS })
    parts.push({ shape: 'cylinder', layer: 'gearbox', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
  }
  return parts
}
