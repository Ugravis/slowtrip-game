import type { Vec3 } from '@/game/core/math'
import type { TrackedSpec } from './vehicleConfig'

/**
 * Where a tracked vehicle's drive components sit, chassis space, as the game and the blueprint draw them.
 * Hydrostatic: a tandem pump on the engine (one section per track), a hose along each side of the frame
 * from the pump's underside to the travel motor in each sprocket's hub. Mechanical: the gearbox behind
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
/** The pump's two ports, either side of its middle underneath; how deep a hose's end goes into a port. */
const PORT_SPREAD = 0.06
const PORT_DEPTH = 0.02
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

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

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
    // Inner face of each travel motor; its port high on it.
    const face = hubX - HUB_LENGTH / 2
    const portY = s.y + HUB_RADIUS / 2
    for (const side of [-1, 1]) {
      parts.push({ shape: 'cylinder', layer: 'engine', axis: 'x', center: hub(side), radius: HUB_RADIUS, length: HUB_LENGTH })
      // Out of the pump's underside (both side by side), just under it across to the hose's run inboard
      // of the frame, down to the motor's port height, along to the sprocket, into the motor. A pump off
      // to one side: the far hose crosses over the near one's run.
      const px = pump.x + side * PORT_SPREAD
      const x = side * HOSE_X
      const near = Math.sign(pump.x) === side && Math.abs(pump.x) > HOSE_X - PORT_SPREAD
      const under = pump.y - PUMP_RADIUS - 2 * HOSE_RADIUS - (near ? 3 * HOSE_RADIUS : 0)
      const path: Vec3[] = [
        { x: px, y: pump.y - Math.sqrt(PUMP_RADIUS ** 2 - PORT_SPREAD ** 2) + PORT_DEPTH, z: pump.z },
        { x: px, y: under, z: pump.z },
        { x, y: under, z: pump.z },
        { x, y: portY, z: pump.z },
        { x, y: portY, z: s.z },
        { x: side * (face + PORT_DEPTH), y: portY, z: s.z },
      ]
      for (let i = 1; i < path.length; i++) if (dist(path[i - 1]!, path[i]!) > 1e-3) parts.push({ shape: 'rod', layer: 'hydraulic', from: path[i - 1]!, to: path[i]!, radius: HOSE_RADIUS })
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
