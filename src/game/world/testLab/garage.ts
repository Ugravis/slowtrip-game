import { label, type StationOut } from './stationKit'
import type { LabGarage, LabSegment } from './types'

/**
 * Open hangar, north-bound: clear width and height for the widest and tallest train (2.56 m wide;
 * about 5 m tall with a vehicle strapped on a carrier), length for a long vehicle under the roof.
 * Open at both ends: a train drives through.
 */
const CLEAR_WIDTH = 7
const CLEAR_HEIGHT = 6
const LENGTH = 15
/** Floor markings run this far past each end of the hangar, along Z. */
const APRON = 5

/**
 * Garage: an open agricultural hangar south of the repair shop. Parked inside, the action key opens
 * the garage window (see `GarageZone`).
 */
export const garage = (x: number, z: number): StationOut & { garages: LabGarage[] } => {
  const hangar: LabGarage = { id: 'lab-garage-1', center: { x, y: 0, z }, width: CLEAR_WIDTH, length: LENGTH, height: CLEAR_HEIGHT }
  const segments: LabSegment[] = []
  const halfW = CLEAR_WIDTH / 2
  const halfL = LENGTH / 2 + APRON
  for (const sx of [-1, 1]) segments.push({ ax: x + sx * (halfW - 0.6), az: z - halfL, bx: x + sx * (halfW - 0.6), bz: z + halfL, width: 0.12 })
  segments.push({ ax: x - halfW + 1, az: z, bx: x + halfW - 1, bz: z, width: 0.2 })
  const start = { x, z: z + halfL + 6, yaw: 0 }
  const p = { x, z: z + halfL, yaw: 0 }
  return {
    station: {
      id: 'garage',
      name: 'Garage',
      start,
      bounds: { minX: x - halfW - 3, maxX: x + halfW + 3, minZ: z - halfL - 3, maxZ: start.z + 3 },
    },
    garages: [hangar],
    segments,
    labels: [label(p, 'GARAGE', -3, 0, 0, 0, 1.1)],
  }
}
