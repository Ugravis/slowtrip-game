import { label, type StationOut } from './stationKit'
import type { LabRepairBay, LabSegment } from './types'

/** Pad, north-bound: room for the 10x10 (2.5 m wide, 10 m long) and a margin. */
const BAY_WIDTH = 7
const BAY_LENGTH = 13
/** Floor markings run this far past each end of the pad, along Z. */
const APRON = 5
/** Room east of the pad for the container and the crates (see `RepairShop`). */
const YARD = 6

/**
 * Repair shop: an open-air pad next to the fuel station, a parts container and crates beside it.
 * Parked on the pad, one press of the action key restores the vehicle (see `RepairZone`).
 */
export const repairShop = (x: number, z: number): StationOut & { bays: LabRepairBay[] } => {
  const bay: LabRepairBay = { id: 'lab-repair-1', center: { x, y: 0, z }, width: BAY_WIDTH, length: BAY_LENGTH }
  const segments: LabSegment[] = []
  const halfW = BAY_WIDTH / 2
  const halfL = BAY_LENGTH / 2 + APRON
  // Lane edges along the pad and its aprons, and the stop line at the pad center.
  for (const sx of [-1, 1]) segments.push({ ax: x + sx * (halfW - 0.4), az: z - halfL, bx: x + sx * (halfW - 0.4), bz: z + halfL, width: 0.12 })
  segments.push({ ax: x - halfW + 0.6, az: z, bx: x + halfW - 0.6, bz: z, width: 0.2 })
  const start = { x, z: z + halfL + 6, yaw: 0 }
  const p = { x, z: z + halfL, yaw: 0 }
  return {
    station: {
      id: 'repair-shop',
      name: 'Repair shop',
      start,
      bounds: { minX: x - halfW - 3, maxX: x + halfW + YARD + 3, minZ: z - halfL - 3, maxZ: start.z + 3 },
    },
    bays: [bay],
    segments,
    labels: [label(p, 'REPAIR', -3, 0, 0, 0, 1.1)],
  }
}
