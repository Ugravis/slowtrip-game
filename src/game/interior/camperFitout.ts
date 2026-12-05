import type { CargoBaySpec } from '@/game/cargo'
import type { FurnitureBox, InteriorBox, InteriorSpec, OpeningSpec, SwitchSpec } from './interiorSpec'
import type { FitoutLayout } from './layouts'

const FLOOR = -0.04
/** Bed platform height: the garage under it, the mattress on it. */
const BED_TOP = 0.86
const BED_FRONT = 1.75
const WORKTOP = 0.82

/** The cab's front: the dash, over the driver's heels. */
const DASH = -1.25

const SHELL = { floor: FLOOR, ceiling: 1.84, min: { x: -0.88, z: DASH }, max: { x: 0.88, z: 3.05 }, outer: { left: -1.0, right: 1.0, rear: 3.11 } }

/** The sliding door on the right, with a window, and the two rear doors onto the load: shared by every layout. */
const OPENINGS: OpeningSpec[] = [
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
    // Onto the load: nobody walks through.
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
]

/** Kitchen run on the left: base units, worktop, hob, sink and tap, wall cupboard. */
const KITCHEN: FurnitureBox[] = [
  { kind: 'wood', center: { x: -0.59, y: (FLOOR + WORKTOP - 0.04) / 2, z: 0.6 }, size: { x: 0.58, y: WORKTOP - 0.04 - FLOOR, z: 1.2 } },
  { kind: 'wood', center: { x: -0.57, y: WORKTOP - 0.02, z: 0.6 }, size: { x: 0.62, y: 0.04, z: 1.22 } },
  { kind: 'hob', center: { x: -0.58, y: WORKTOP + 0.01, z: 0.3 }, size: { x: 0.42, y: 0.02, z: 0.36 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.21 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.39 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.01, z: 0.85 }, size: { x: 0.36, y: 0.02, z: 0.32 } },
  { kind: 'steel', center: { x: -0.82, y: WORKTOP + 0.1, z: 0.85 }, size: { x: 0.03, y: 0.2, z: 0.03 } },
  { kind: 'wood', center: { x: -0.71, y: 1.64, z: 0.6 }, size: { x: 0.34, y: 0.36, z: 1.2 } },
].map((f) => ({ ...f, part: 'kitchen' }) as FurnitureBox)

const KITCHEN_OBSTACLE: InteriorBox = { center: { x: -0.58, y: 0.4, z: 0.6 }, size: { x: 0.6, y: 0.9, z: 1.22 } }

/** Wardrobe column behind the sliding door. */
const WARDROBE_BOX: InteriorBox = { center: { x: 0.63, y: 0.89, z: 1.435 }, size: { x: 0.5, y: 1.86, z: 0.57 } }
const WARDROBE: FurnitureBox = { kind: 'wood', ...WARDROBE_BOX, part: 'wardrobe' }

/** The driver's seat, legs and wheel, against the left wall from the dash. */
const DRIVER: InteriorBox = { center: { x: -0.6, y: 0.4, z: (DASH - 0.05 - 0.4) / 2 }, size: { x: 0.8, y: 0.9, z: -0.4 - (DASH - 0.05) } }

const HOB: SwitchSpec = {
  id: 'hob',
  at: { x: -0.06, z: 0.3 },
  reach: 0.45,
  glow: [0.21, 0.39].map((z) => ({ center: { x: -0.58, y: WORKTOP + 0.032, z }, size: { x: 0.1, y: 0.004, z: 0.1 } })),
  color: '#ff5a1f',
}

/** The driver's seat: from anywhere in the cab's free side. */
const HELM = { x: -0.5, z: -0.85, reach: 0.9 }

/**
 * Camper fit-out of the panel van's high-roof body (inner faces ±0.88 m, floor to roof 1.88 m), open
 * to the cab: a sliding door on the right with a window, two rear doors onto a garage under a cross
 * bed, a kitchen run (hob, sink, wall cupboard) facing the sliding door, a wardrobe column behind it.
 * No passenger seat: the walker gets to the wheel past the driver's.
 */
export const CAMPER_FITOUT: InteriorSpec = {
  ...SHELL,
  openings: OPENINGS,
  furniture: [
    // Cross bed: platform over the garage, mattress, pillow.
    { kind: 'wood', center: { x: 0, y: BED_TOP - 0.02, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.04, z: 3.05 - BED_FRONT }, part: 'bed' },
    { kind: 'fabric', center: { x: 0, y: BED_TOP + 0.07, z: 2.4 }, size: { x: 1.72, y: 0.14, z: 1.26 }, part: 'bed' },
    { kind: 'fabric', center: { x: -0.62, y: BED_TOP + 0.18, z: 2.4 }, size: { x: 0.3, y: 0.08, z: 0.55 }, part: 'bed' },
    ...KITCHEN,
    WARDROBE,
  ],
  obstacles: [{ center: { x: 0, y: 0.4, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.9, z: 3.05 - BED_FRONT } }, KITCHEN_OBSTACLE, WARDROBE_BOX, DRIVER],
  switches: [HOB],
  helm: HELM,
}

/** The garage under the bed: what the van carries, reached by the rear doors. */
// Its floor a little over the room's, the two faces never coplanar.
export const CAMPER_GARAGE: CargoBaySpec = {
  center: { x: 0, y: 0.4, z: 2.41 },
  halfExtents: { x: 0.86, y: 0.4, z: 0.63 },
  maxMass: 400,
  maxVolume: 1.6,
}

/** Dinette across the rear: two benches over lockers, a table between them. */
const BENCH_TOP = 0.45
const DINETTE: FurnitureBox[] = [-1, 1].flatMap((side) => [
  { kind: 'wood', center: { x: side * 0.7, y: (FLOOR + BENCH_TOP) / 2, z: 2.5 }, size: { x: 0.36, y: BENCH_TOP - FLOOR, z: 1.1 }, part: 'dinette' } as FurnitureBox,
  { kind: 'fabric', center: { x: side * 0.7, y: BENCH_TOP + 0.05, z: 2.5 }, size: { x: 0.34, y: 0.1, z: 1.06 }, part: 'dinette' } as FurnitureBox,
  { kind: 'fabric', center: { x: side * 0.84, y: BENCH_TOP + 0.3, z: 2.5 }, size: { x: 0.06, y: 0.4, z: 1.06 }, part: 'dinette' } as FurnitureBox,
])
const TABLE: FurnitureBox[] = [
  { kind: 'wood', center: { x: 0, y: 0.72, z: 2.5 }, size: { x: 0.56, y: 0.04, z: 0.8 }, part: 'dinette' },
  { kind: 'steel', center: { x: 0, y: (FLOOR + 0.72) / 2, z: 2.5 }, size: { x: 0.05, y: 0.72 - FLOOR, z: 0.05 }, part: 'dinette' },
]

/** A fold-down bench behind the sliding door, a hold with a shelving frame across the rear. */
const FRAME: FurnitureBox[] = [-1, 1].flatMap((side) =>
  [2.05, 3.0].map((z) => ({ kind: 'steel', center: { x: side * 0.85, y: 0.62, z }, size: { x: 0.04, y: 1.3, z: 0.04 }, part: 'rack' }) as FurnitureBox),
)
const RAIL: FurnitureBox[] = [-1, 1].map((side) => ({ kind: 'steel', center: { x: side * 0.85, y: 1.28, z: 2.525 }, size: { x: 0.04, y: 0.04, z: 0.99 }, part: 'rack' }) as FurnitureBox)

/** What each layout leaves of the load bay, and what it weighs over the touring one. */
export const CAMPER_LAYOUTS: readonly FitoutLayout[] = [
  { id: 'touring', interior: CAMPER_FITOUT, cargo: CAMPER_GARAGE, mass: 0 },
  {
    id: 'lounge',
    interior: {
      ...SHELL,
      openings: OPENINGS,
      furniture: [...KITCHEN, WARDROBE, ...DINETTE, ...TABLE],
      obstacles: [
        KITCHEN_OBSTACLE,
        WARDROBE_BOX,
        DRIVER,
        { center: { x: -0.7, y: 0.2, z: 2.5 }, size: { x: 0.38, y: 0.9, z: 1.1 } },
        { center: { x: 0.7, y: 0.2, z: 2.5 }, size: { x: 0.38, y: 0.9, z: 1.1 } },
      ],
      switches: [HOB],
      helm: HELM,
    },
    // The bench lockers, one box under both.
    cargo: { center: { x: 0, y: 0.185, z: 2.5 }, halfExtents: { x: 0.86, y: 0.225, z: 0.55 }, maxMass: 180, maxVolume: 0.45 },
    mass: -20,
  },
  {
    id: 'expedition',
    interior: {
      ...SHELL,
      openings: OPENINGS,
      furniture: [
        ...KITCHEN,
        { kind: 'wood', center: { x: 0.7, y: (FLOOR + BENCH_TOP) / 2, z: 1.5 }, size: { x: 0.36, y: BENCH_TOP - FLOOR, z: 0.9 }, part: 'bench' },
        { kind: 'fabric', center: { x: 0.7, y: BENCH_TOP + 0.05, z: 1.5 }, size: { x: 0.34, y: 0.1, z: 0.86 }, part: 'bench' },
        ...FRAME,
        ...RAIL,
        { kind: 'steel', center: { x: 0, y: -0.02, z: 2.525 }, size: { x: 1.7, y: 0.02, z: 1.0 }, part: 'rack' },
      ],
      obstacles: [KITCHEN_OBSTACLE, DRIVER, { center: { x: 0.7, y: 0.2, z: 1.5 }, size: { x: 0.38, y: 0.9, z: 0.9 } }],
      switches: [HOB],
      helm: HELM,
    },
    // No bed, no wardrobe: the whole rear is a hold, up to the shelving rail.
    cargo: { center: { x: 0, y: 0.6, z: 2.525 }, halfExtents: { x: 0.84, y: 0.64, z: 0.5 }, maxMass: 650, maxVolume: 1.9 },
    mass: -150,
  },
]
