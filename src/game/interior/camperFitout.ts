import type { InteriorSpec } from './interiorSpec'

const FLOOR = -0.04
/** Bed platform height: the garage under it, the mattress on it. */
const BED_TOP = 0.86
const BED_FRONT = 1.75
const WORKTOP = 0.82

/** The cab's front: the dash, over the driver's heels. */
const DASH = -1.25

/**
 * Camper fit-out of the panel van's high-roof body (inner faces ±0.88 m, floor to roof 1.88 m), open
 * to the cab: a sliding door on the right with a window, two rear doors onto a garage under a cross
 * bed, a kitchen run (hob, sink, wall cupboard) facing the sliding door, a wardrobe column behind it.
 * No passenger seat: the walker gets to the wheel past the driver's.
 */
export const CAMPER_FITOUT: InteriorSpec = {
  floor: FLOOR,
  ceiling: 1.84,
  min: { x: -0.88, z: DASH },
  max: { x: 0.88, z: 3.05 },
  outer: { left: -1.0, right: 1.0, rear: 3.11 },
  openings: [
    {
      id: 'side',
      wall: 'right',
      from: -0.15,
      to: 1.1,
      bottom: -0.45,
      top: 1.5,
      leaves: [{ kind: 'slide', from: -0.15, to: 1.1, travel: 1.3, window: { width: 0.8, height: 0.45, y: 1.12 } }],
    },
    {
      // Onto the garage: the bed fills the doorway, nobody walks through.
      id: 'rear',
      wall: 'rear',
      from: -0.82,
      to: 0.82,
      bottom: -0.4,
      top: 1.72,
      walkThrough: false,
      leaves: [
        { kind: 'hinge', from: -0.82, to: 0, hinge: 'from', angle: Math.PI / 2 },
        { kind: 'hinge', from: 0, to: 0.82, hinge: 'to', angle: Math.PI / 2 },
      ],
    },
  ],
  furniture: [
    // Cross bed: platform over the garage, mattress, pillow.
    { kind: 'wood', center: { x: 0, y: BED_TOP - 0.02, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.04, z: 3.05 - BED_FRONT } },
    { kind: 'fabric', center: { x: 0, y: BED_TOP + 0.07, z: 2.4 }, size: { x: 1.72, y: 0.14, z: 1.26 } },
    { kind: 'fabric', center: { x: -0.62, y: BED_TOP + 0.18, z: 2.4 }, size: { x: 0.3, y: 0.08, z: 0.55 } },
    // Kitchen run on the left: base units, worktop, hob, sink and tap, wall cupboard.
    { kind: 'wood', center: { x: -0.59, y: (FLOOR + WORKTOP - 0.04) / 2, z: 0.6 }, size: { x: 0.58, y: WORKTOP - 0.04 - FLOOR, z: 1.2 } },
    { kind: 'wood', center: { x: -0.57, y: WORKTOP - 0.02, z: 0.6 }, size: { x: 0.62, y: 0.04, z: 1.22 } },
    { kind: 'hob', center: { x: -0.58, y: WORKTOP + 0.01, z: 0.3 }, size: { x: 0.42, y: 0.02, z: 0.36 } },
    { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.21 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
    { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.39 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
    { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.01, z: 0.85 }, size: { x: 0.36, y: 0.02, z: 0.32 } },
    { kind: 'steel', center: { x: -0.82, y: WORKTOP + 0.1, z: 0.85 }, size: { x: 0.03, y: 0.2, z: 0.03 } },
    { kind: 'wood', center: { x: -0.71, y: 1.64, z: 0.6 }, size: { x: 0.34, y: 0.36, z: 1.2 } },
    // Wardrobe column behind the sliding door.
    { kind: 'wood', center: { x: 0.63, y: 0.89, z: 1.435 }, size: { x: 0.5, y: 1.86, z: 0.57 } },
  ],
  obstacles: [
    { center: { x: 0, y: 0.4, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.9, z: 3.05 - BED_FRONT } },
    { center: { x: -0.58, y: 0.4, z: 0.6 }, size: { x: 0.6, y: 0.9, z: 1.22 } },
    { center: { x: 0.63, y: 0.89, z: 1.435 }, size: { x: 0.5, y: 1.86, z: 0.57 } },
    // The driver's seat, legs and wheel, against the left wall from the dash.
    { center: { x: -0.6, y: 0.4, z: (DASH - 0.05 - 0.4) / 2 }, size: { x: 0.8, y: 0.9, z: -0.4 - (DASH - 0.05) } },
  ],
  switches: [
    {
      id: 'hob',
      at: { x: -0.06, z: 0.3 },
      reach: 0.45,
      glow: [0.21, 0.39].map((z) => ({ center: { x: -0.58, y: WORKTOP + 0.032, z }, size: { x: 0.1, y: 0.004, z: 0.1 } })),
      color: '#ff5a1f',
    },
  ],
  // The driver's seat: from anywhere in the cab's free side.
  helm: { x: -0.5, z: -0.85, reach: 0.9 },
}

/** The garage under the bed: what the van carries, reached by the rear doors. */
// Its floor a little over the room's, the two faces never coplanar.
export const CAMPER_GARAGE = {
  center: { x: 0, y: 0.4, z: 2.41 },
  halfExtents: { x: 0.86, y: 0.4, z: 0.63 },
  maxMass: 400,
  maxVolume: 1.6,
}
