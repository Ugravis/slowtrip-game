import type { InteriorSpec } from './interiorSpec'

const FLOOR = -0.17
const CEILING = 2.25
const WORKTOP = FLOOR + 0.82
/** The upper deck's floor, over the pick-up's bed: the bedroom. */
const LOFT = 0.7

/**
 * Camper fit-out of the fifth-wheel caravan's living box (outer faces ±1.25 m, rear 4.7 m, its front
 * open above 0.65 m onto the upper deck): a door on the right hinged at its rear edge, between the
 * windows; a kitchen run facing it; a wardrobe and a fridge on the right; a lounge across the rear;
 * the bed up on the deck, over the pick-up.
 */
export const CARAVAN_FITOUT: InteriorSpec = {
  floor: FLOOR,
  ceiling: CEILING,
  min: { x: -1.2, z: -0.5 },
  max: { x: 1.2, z: 4.65 },
  outer: { left: -1.25, right: 1.25, rear: 4.7 },
  openings: [
    {
      id: 'entry',
      wall: 'right',
      from: 1.9,
      to: 2.6,
      bottom: -0.22,
      top: 1.85,
      leaves: [{ kind: 'hinge', from: 1.9, to: 2.6, hinge: 'to', angle: Math.PI / 2 }],
    },
  ],
  furniture: [
    // The bed on the upper deck, pillows at its front.
    { kind: 'fabric', center: { x: 0, y: LOFT + 0.09, z: -1.65 }, size: { x: 2.3, y: 0.18, z: 2.0 } },
    { kind: 'fabric', center: { x: -0.5, y: LOFT + 0.23, z: -2.45 }, size: { x: 0.6, y: 0.1, z: 0.3 } },
    { kind: 'fabric', center: { x: 0.5, y: LOFT + 0.23, z: -2.45 }, size: { x: 0.6, y: 0.1, z: 0.3 } },
    // Kitchen run on the left: base units, worktop, hob, sink and tap, wall cupboard.
    { kind: 'wood', center: { x: -0.91, y: (FLOOR + WORKTOP - 0.04) / 2, z: 2.3 }, size: { x: 0.58, y: WORKTOP - 0.04 - FLOOR, z: 1.4 } },
    { kind: 'wood', center: { x: -0.89, y: WORKTOP - 0.02, z: 2.3 }, size: { x: 0.62, y: 0.04, z: 1.42 } },
    { kind: 'hob', center: { x: -0.9, y: WORKTOP + 0.01, z: 1.95 }, size: { x: 0.42, y: 0.02, z: 0.36 } },
    { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.025, z: 1.86 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
    { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.025, z: 2.04 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
    { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.01, z: 2.6 }, size: { x: 0.36, y: 0.02, z: 0.34 } },
    { kind: 'steel', center: { x: -1.14, y: WORKTOP + 0.1, z: 2.6 }, size: { x: 0.03, y: 0.2, z: 0.03 } },
    { kind: 'wood', center: { x: -1.03, y: 1.93, z: 2.3 }, size: { x: 0.34, y: 0.6, z: 1.4 } },
    // Wardrobe in the front right corner, fridge before the door, under the window.
    { kind: 'wood', center: { x: 0.95, y: (FLOOR + 2.25) / 2, z: -0.1 }, size: { x: 0.5, y: 2.25 - FLOOR, z: 0.8 } },
    { kind: 'steel', center: { x: 0.95, y: (FLOOR + 0.95) / 2, z: 1.5 }, size: { x: 0.5, y: 0.95 - FLOOR, z: 0.6 } },
    // Lounge across the rear: bench, cushion, backrest; a table on one leg.
    { kind: 'wood', center: { x: 0, y: (FLOOR + 0.25) / 2, z: 4.4 }, size: { x: 2.4, y: 0.25 - FLOOR, z: 0.5 } },
    { kind: 'fabric', center: { x: 0, y: 0.31, z: 4.4 }, size: { x: 2.36, y: 0.12, z: 0.48 } },
    { kind: 'fabric', center: { x: 0, y: 0.66, z: 4.6 }, size: { x: 2.36, y: 0.58, z: 0.1 } },
    { kind: 'wood', center: { x: 0, y: 0.57, z: 3.75 }, size: { x: 0.9, y: 0.04, z: 0.6 } },
    { kind: 'steel', center: { x: 0, y: (FLOOR + 0.55) / 2, z: 3.75 }, size: { x: 0.06, y: 0.55 - FLOOR, z: 0.06 } },
    // Ceiling light over the lounge.
    { kind: 'steel', center: { x: 0, y: CEILING - 0.02, z: 3.2 }, size: { x: 0.5, y: 0.04, z: 0.5 } },
  ],
  obstacles: [
    { center: { x: -0.9, y: 0.3, z: 2.3 }, size: { x: 0.6, y: 0.9, z: 1.42 } },
    { center: { x: 0.95, y: 1, z: -0.1 }, size: { x: 0.5, y: 2.4, z: 0.8 } },
    { center: { x: 0.95, y: 0.4, z: 1.5 }, size: { x: 0.5, y: 1.1, z: 0.6 } },
    { center: { x: 0, y: 0.3, z: 4.4 }, size: { x: 2.4, y: 0.9, z: 0.5 } },
    { center: { x: 0, y: 0.3, z: 3.75 }, size: { x: 0.9, y: 0.9, z: 0.6 } },
  ],
  switches: [
    {
      id: 'hob',
      at: { x: -0.38, z: 1.95 },
      reach: 0.45,
      glow: [1.86, 2.04].map((z) => ({ center: { x: -0.9, y: WORKTOP + 0.032, z }, size: { x: 0.1, y: 0.004, z: 0.1 } })),
      color: '#ff5a1f',
    },
    {
      id: 'light',
      at: { x: 0.5, z: 3.2 },
      reach: 0.6,
      glow: [{ center: { x: 0, y: CEILING - 0.045, z: 3.2 }, size: { x: 0.44, y: 0.01, z: 0.44 } }],
      color: '#fff4d6',
    },
  ],
}

/** Lockers in the lounge's bench: what the caravan carries. */
export const CARAVAN_LOCKERS = {
  center: { x: 0, y: 0.04, z: 4.4 },
  halfExtents: { x: 1.15, y: 0.19, z: 0.22 },
  maxMass: 150,
  maxVolume: 0.35,
}
