import type { Vec3 } from '@/game/core/math'
import { frameRails } from './drivelineLayout'
import type { TrackedSpec } from './vehicleConfig'

/**
 * Where a tracked vehicle's drive components sit, chassis space, as the game and the blueprint draw them.
 * Hydrostatic: a tandem pump on the engine (one section per track), a hose along each side of the frame
 * to the travel motor in each sprocket's hub. Mechanical: the gearbox behind the engine, the propshaft
 * along the middle, nearly level, to a transfer box at the back (the steering differential inside),
 * a shaft from it to each sprocket's final drive.
 */
export type TrackDrivePart = (
  | { shape: 'box'; center: Vec3; size: Vec3 }
  | { shape: 'rod'; from: Vec3; to: Vec3; radius: number }
  | { shape: 'cylinder'; axis: 'x' | 'z'; center: Vec3; radius: number; length: number }
) & {
  /** Drawn as the wheeled vehicles' same parts: the engine's (pump, motors), shafts, boxes. */
  layer: TrackDriveLayer
  /** Shafts: the track whose speed turns it (0 left, 1 right), or both (the propshaft). */
  spin?: 0 | 1 | 'both'
}

export type TrackDriveLayer = 'engine' | 'hydraulic' | 'gearbox' | 'transfer' | 'differential' | 'propshaft' | 'halfShaft'

/** Tandem pump: radius and length (both sections); hoses' radius and their run, inboard of the rails. */
const PUMP_RADIUS = 0.15
const PUMP_LENGTH = 0.45
const HOSE_RADIUS = 0.03
const HOSE_X = 0.3
/** Hoses run this far above the frame's bottom. */
const HOSE_LIFT = 0.04
/** Travel motor (in the sprocket's hub, inboard) and final drive: radius and length. */
const HUB_RADIUS = 0.18
const HUB_LENGTH = 0.24
/** Gap between the belt's inner edge and the motor or final drive. */
const HUB_GAP = 0.04
/** Gearbox behind the engine; the transfer box this far ahead of the sprockets' axle. */
const GEARBOX: Vec3 = { x: 0.55, y: 0.5, z: 0.6 }
const TRANSFER: Vec3 = { x: 0.7, y: 0.4, z: 0.45 }
const TRANSFER_LEAD = 0.75
/** The propshaft falls this much from the gearbox to the transfer box: nearly level. */
const PROP_DROP = 0.05
const PROP_RADIUS = 0.04
const SHAFT_RADIUS = 0.035

export const buildTrackDriveLayout = (spec: TrackedSpec): TrackDrivePart[] => {
  const parts: TrackDrivePart[] = []
  const { center: e, size } = spec.engine
  const s = spec.sprocket
  // The motor or final drive, inboard of each belt on the sprocket's axis.
  const hubX = spec.track / 2 - spec.wheelWidth / 2 - HUB_GAP - HUB_LENGTH / 2
  const hub = (side: number): Vec3 => ({ x: side * hubX, y: s.y, z: s.z })
  if (spec.transmission.kind === 'hydrostatic') {
    // The pump faces the middle of the vehicle (the sprockets lie past the engine when it sits at the back).
    const toward = Math.sign(-e.z) || 1
    const pump: Vec3 = { x: e.x, y: e.y - size.y / 4, z: e.z + (toward * (size.z + PUMP_LENGTH)) / 2 }
    parts.push({ shape: 'cylinder', layer: 'engine', axis: 'z', center: pump, radius: PUMP_RADIUS, length: PUMP_LENGTH })
    const y = frameRails(spec).bottom + HOSE_LIFT
    // Out of the pump's end, across at its height, down through the deck to the frame, along it.
    const z = pump.z + toward * (PUMP_LENGTH / 2 + HOSE_RADIUS)
    for (const side of [-1, 1]) {
      parts.push({ shape: 'cylinder', layer: 'engine', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
      const x = side * HOSE_X
      const out: Vec3 = { x: pump.x, y: pump.y, z }
      const across: Vec3 = { x, y: pump.y, z }
      const down: Vec3 = { x, y, z }
      const back: Vec3 = { x, y, z: s.z - Math.sign(s.z - z) * 0.3 }
      const motor: Vec3 = { x: side * (hubX - HUB_LENGTH / 2), y: s.y, z: s.z }
      for (const [a, b] of [
        [out, across],
        [across, down],
        [down, back],
        [back, motor],
      ] as const)
        parts.push({ shape: 'rod', layer: 'hydraulic', from: a, to: b, radius: HOSE_RADIUS })
    }
    return parts
  }
  // The engine's face toward the sprockets, along z.
  const dir = Math.sign(s.z - e.z) || 1
  const face = e.z + (dir * size.z) / 2
  const box: Vec3 = { x: e.x, y: e.y - (size.y - GEARBOX.y) / 2, z: face + (dir * GEARBOX.z) / 2 }
  parts.push({ shape: 'box', layer: 'gearbox', center: box, size: GEARBOX })
  // Propshaft from the gearbox's output, low on its back, along the middle to the transfer box.
  const output: Vec3 = { x: box.x, y: box.y - GEARBOX.y / 4, z: box.z + (dir * GEARBOX.z) / 2 }
  const transfer: Vec3 = { x: 0, y: output.y - PROP_DROP, z: s.z - dir * TRANSFER_LEAD }
  parts.push({ shape: 'box', layer: 'transfer', center: transfer, size: TRANSFER })
  parts.push({ shape: 'rod', layer: 'propshaft', from: output, to: { ...transfer, x: output.x, z: transfer.z - (dir * TRANSFER.z) / 2 }, radius: PROP_RADIUS, spin: 'both' })
  for (const side of [-1, 1] as const) {
    const from: Vec3 = { x: (side * TRANSFER.x) / 2, y: transfer.y, z: transfer.z }
    parts.push({ shape: 'rod', layer: 'halfShaft', from, to: hub(side), radius: SHAFT_RADIUS, spin: side < 0 ? 0 : 1 })
    parts.push({ shape: 'cylinder', layer: 'differential', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
  }
  return parts
}
