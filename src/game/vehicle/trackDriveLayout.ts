import type { Vec3 } from '@/game/core/math'
import { frameRails } from './drivelineLayout'
import type { TrackedSpec } from './vehicleConfig'

/**
 * Where a tracked vehicle's drive components sit, chassis space, as the game and the blueprint draw them.
 * Hydrostatic: a tandem pump on the engine (one section per track), a hose along each side of the frame
 * from a port on its section to the travel motor in each sprocket's hub. Mechanical: the gearbox behind
 * the engine, the propshaft sloping down to a drop box in the middle, then level to a transfer box between
 * the sprockets (the steering differential inside), a cross shaft from it to each sprocket's final drive.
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
/** How deep a hose goes into its port; its crimped fitting's radius and length out of it. */
const PORT_DEPTH = 0.02
const FITTING_RADIUS = 0.045
const FITTING_LENGTH = 0.06
/** Travel motor (in the sprocket's hub, inboard) and final drive: radius and length. */
const HUB_RADIUS = 0.18
const HUB_LENGTH = 0.24
/** Gap between the belt's inner edge and the motor or final drive. */
const HUB_GAP = 0.04
/** Gearbox behind the engine, drop box under the middle of the vehicle, transfer box between the sprockets. */
const GEARBOX: Vec3 = { x: 0.55, y: 0.5, z: 0.6 }
const DROP: Vec3 = { x: 0.3, y: 0.3, z: 0.3 }
const TRANSFER: Vec3 = { x: 0.7, y: 0.4, z: 0.45 }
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
    // Inner face of each travel motor; its port high on it.
    const face = hubX - HUB_LENGTH / 2
    const portY = s.y + HUB_RADIUS / 2
    for (const side of [-1, 1]) {
      parts.push({ shape: 'cylinder', layer: 'engine', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
      // Each track's pump section, one behind the other: its port on its side of the pump.
      const pz = pump.z + (side * PUMP_LENGTH) / 4
      const x = side * HOSE_X
      // Out of the port, down through the deck to the frame, along it to the sprocket, up and into the motor.
      const path: Vec3[] = [
        { x: side * (PUMP_RADIUS - PORT_DEPTH), y: pump.y, z: pz },
        { x, y: pump.y, z: pz },
        { x, y, z: pz },
        { x, y, z: s.z },
        { x, y: portY, z: s.z },
        { x: side * (face + PORT_DEPTH), y: portY, z: s.z },
      ]
      for (let i = 1; i < path.length; i++) parts.push({ shape: 'rod', layer: 'hydraulic', from: path[i - 1]!, to: path[i]!, radius: HOSE_RADIUS })
      // Crimped fittings where the hose screws into the pump and the motor.
      const fitting = (at: number, out: number, fy: number, fz: number): TrackDrivePart => ({
        shape: 'rod',
        layer: 'hydraulic',
        from: { x: side * (at - PORT_DEPTH / 2), y: fy, z: fz },
        to: { x: side * (at + out * FITTING_LENGTH), y: fy, z: fz },
        radius: FITTING_RADIUS,
      })
      parts.push(fitting(PUMP_RADIUS, 1, pump.y, pz), fitting(face, -1, portY, s.z))
    }
    return parts
  }
  // The engine's face toward the sprockets, along z.
  const dir = Math.sign(s.z - e.z) || 1
  const front = e.z + (dir * size.z) / 2
  const box: Vec3 = { x: e.x, y: e.y - (size.y - GEARBOX.y) / 2, z: front + (dir * GEARBOX.z) / 2 }
  parts.push({ shape: 'box', layer: 'gearbox', center: box, size: GEARBOX })
  // Propshaft from the gearbox's output, low on its back, sloping down to a drop box in the middle of the
  // vehicle; on level with the sprockets' axle from there to the transfer box between them; a cross shaft
  // out of each side to its final drive.
  const output: Vec3 = { x: box.x, y: box.y - GEARBOX.y / 4, z: box.z + (dir * GEARBOX.z) / 2 }
  const mid = (s.z + spec.idler.z) / 2
  const drop: Vec3 = { x: output.x, y: s.y, z: (dir > 0 ? Math.max : Math.min)(mid, output.z + dir * 2 * DROP.z) }
  parts.push({ shape: 'box', layer: 'transfer', center: drop, size: DROP })
  const transfer: Vec3 = { x: 0, y: s.y, z: s.z }
  parts.push({ shape: 'box', layer: 'transfer', center: transfer, size: TRANSFER })
  parts.push({ shape: 'rod', layer: 'propshaft', from: output, to: { ...drop, z: drop.z - (dir * DROP.z) / 2 }, radius: PROP_RADIUS, spin: 'both' })
  parts.push({ shape: 'rod', layer: 'propshaft', from: { ...drop, z: drop.z + (dir * DROP.z) / 2 }, to: { ...transfer, x: drop.x, z: transfer.z - (dir * TRANSFER.z) / 2 }, radius: PROP_RADIUS, spin: 'both' })
  for (const side of [-1, 1] as const) {
    const from: Vec3 = { x: (side * TRANSFER.x) / 2, y: transfer.y, z: transfer.z }
    const to: Vec3 = { x: side * (hubX - HUB_LENGTH / 2), y: s.y, z: s.z }
    parts.push({ shape: 'rod', layer: 'halfShaft', from, to, radius: SHAFT_RADIUS, spin: side < 0 ? 0 : 1 })
    parts.push({ shape: 'cylinder', layer: 'differential', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
  }
  return parts
}
