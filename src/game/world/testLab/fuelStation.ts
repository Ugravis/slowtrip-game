import { HOSE_REACH } from '@/game/interact'
import { label, type StationOut } from './stationKit'
import type { LabFuelPump, LabSegment } from './types'

/** Lane width each side of the pump island: room for the widest vehicle (2.5 m) and a margin. */
const LANE = 4.5
const ISLAND_HALF_WIDTH = 0.6
const ISLAND_HALF_LENGTH = 3
/** Lane markings run this far each side of the pump, along Z. */
const LANE_HALF_LENGTH = 9
/** Above-ground skid tank, 20 m³: east of the pump, lying along Z. */
const TANK_OFFSET = 9
const TANK_DIAMETER = 2.2
const TANK_LENGTH = 5.5
/** Delivery of a high-flow pump, in liters per minute: the vehicle's filler neck usually limits it. */
const PUMP_RATE = 130

/**
 * Fuel station: one pump on an island between two drive-through lanes (north-bound), fed by a skid
 * tank through a ground pipe. Fillers on the left use the east lane, on the right the west one.
 */
export const fuelStation = (x: number, z: number): StationOut & { pumps: LabFuelPump[] } => {
  const pump: LabFuelPump = {
    id: 'lab-pump-1',
    position: { x, y: 0, z },
    rate: PUMP_RATE,
    tank: { center: { x: x + TANK_OFFSET, y: 0.35 + TANK_DIAMETER / 2, z }, diameter: TANK_DIAMETER, length: TANK_LENGTH },
  }
  const segments: LabSegment[] = []
  const line = (ax: number, az: number, bx: number, bz: number, width = 0.12) => segments.push({ ax, az, bx, bz, width })
  // Island outline.
  for (const sx of [-1, 1]) line(x + sx * ISLAND_HALF_WIDTH, z - ISLAND_HALF_LENGTH, x + sx * ISLAND_HALF_WIDTH, z + ISLAND_HALF_LENGTH)
  for (const sz of [-1, 1]) line(x - ISLAND_HALF_WIDTH, z + sz * ISLAND_HALF_LENGTH, x + ISLAND_HALF_WIDTH, z + sz * ISLAND_HALF_LENGTH)
  // Outer lane edges.
  const outer = ISLAND_HALF_WIDTH + LANE
  for (const sx of [-1, 1]) line(x + sx * outer, z - LANE_HALF_LENGTH, x + sx * outer, z + LANE_HALF_LENGTH)
  const laneCenter = ISLAND_HALF_WIDTH + LANE / 2
  const start = { x: x + laneCenter, z: z + LANE_HALF_LENGTH + 6, yaw: 0 }
  const p = { x, z: z + LANE_HALF_LENGTH, yaw: 0 }
  return {
    station: {
      id: 'fuel-station',
      name: 'Fuel station',
      start,
      bounds: { minX: x - outer - 3, maxX: x + TANK_OFFSET + TANK_DIAMETER + 3, minZ: z - LANE_HALF_LENGTH - 3, maxZ: start.z + 3 },
    },
    pumps: [pump],
    segments,
    // Hose reach: the vehicle's filler cap must stop inside.
    rings: [{ x, z, radius: HOSE_REACH, width: 0.08 }],
    labels: [label(p, 'FUEL', -3, 0, 0, 0, 1.1), label(p, 'filler on the left', -1.5, laneCenter, 0, 0, 0.5), label(p, 'filler on the right', -1.5, -laneCenter, 0, 0, 0.5)],
  }
}
