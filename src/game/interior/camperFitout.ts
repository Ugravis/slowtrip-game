import type { CargoBaySpec } from '@/game/cargo'
import type { FixtureDoor, FurnitureBox, InteriorBox, InteriorSpec, OpeningSpec, SwitchSpec } from './interiorSpec'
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

const part = (name: string, boxes: Omit<FurnitureBox, 'part'>[]): FurnitureBox[] => boxes.map((b) => ({ ...b, part: name }))

/** Shower cabin behind the driver's seat, against the left wall: tray, panels, a glazed door onto the aisle. */
const SHOWER_Z = { from: -0.4, to: 0.3 }
// The panels stand on the tray (no faces shared with it: no z-fighting), the tray off the floor.
const TRAY_TOP = FLOOR + 0.065
const SHOWER: FurnitureBox[] = part('shower', [
  { kind: 'steel', center: { x: -0.57, y: FLOOR + 0.035, z: -0.05 }, size: { x: 0.6, y: 0.06, z: 0.68 } },
  { kind: 'wood', center: { x: -0.57, y: (TRAY_TOP + 1.8) / 2, z: SHOWER_Z.from + 0.015 }, size: { x: 0.62, y: 1.8 - TRAY_TOP, z: 0.03 } },
  { kind: 'wood', center: { x: -0.57, y: (TRAY_TOP + 1.8) / 2, z: SHOWER_Z.to - 0.015 }, size: { x: 0.62, y: 1.8 - TRAY_TOP, z: 0.03 } },
  { kind: 'steel', center: { x: -0.84, y: 1.55, z: -0.05 }, size: { x: 0.06, y: 0.04, z: 0.2 } },
])
const SHOWER_DOOR: FixtureDoor = { id: 'shower', pivot: { x: -0.27, z: 0.25 }, end: { x: -0.27, z: -0.35 }, bottom: -0.02, top: 1.78, swing: -Math.PI / 2 }
/** Its two panels: the door, closed, is the third side. */
const SHOWER_OBSTACLES: InteriorBox[] = [SHOWER_Z.from + 0.015, SHOWER_Z.to - 0.015].map((z) => ({ center: { x: -0.57, y: 0.9, z }, size: { x: 0.62, y: 1.8, z: 0.03 } }))

/** Kitchen run on the left, after the shower: base units, worktop, hob, sink and tap, wall cupboard. */
const KITCHEN: FurnitureBox[] = part('kitchen', [
  { kind: 'wood', center: { x: -0.59, y: (FLOOR + WORKTOP - 0.04) / 2, z: 0.9 }, size: { x: 0.58, y: WORKTOP - 0.04 - FLOOR, z: 1.2 } },
  { kind: 'wood', center: { x: -0.57, y: WORKTOP - 0.02, z: 0.9 }, size: { x: 0.62, y: 0.04, z: 1.22 } },
  { kind: 'hob', center: { x: -0.58, y: WORKTOP + 0.01, z: 0.6 }, size: { x: 0.42, y: 0.02, z: 0.36 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.51 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.025, z: 0.69 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.58, y: WORKTOP + 0.01, z: 1.15 }, size: { x: 0.36, y: 0.02, z: 0.32 } },
  { kind: 'steel', center: { x: -0.82, y: WORKTOP + 0.1, z: 1.15 }, size: { x: 0.03, y: 0.2, z: 0.03 } },
  { kind: 'wood', center: { x: -0.71, y: 1.64, z: 0.9 }, size: { x: 0.34, y: 0.36, z: 1.2 } },
])

const KITCHEN_OBSTACLE: InteriorBox = { center: { x: -0.58, y: 0.4, z: 0.9 }, size: { x: 0.6, y: 0.9, z: 1.22 } }

/** Wardrobe column behind the sliding door. */
const WARDROBE_BOX: InteriorBox = { center: { x: 0.63, y: 0.89, z: 1.435 }, size: { x: 0.5, y: 1.86, z: 0.57 } }
const WARDROBE: FurnitureBox = { kind: 'wood', ...WARDROBE_BOX, part: 'wardrobe' }

/** The driver's seat, legs and wheel, against the left wall from the dash. */
const DRIVER: InteriorBox = { center: { x: -0.6, y: 0.4, z: (DASH - 0.05 - 0.4) / 2 }, size: { x: 0.8, y: 0.9, z: -0.4 - (DASH - 0.05) } }

const HOB: SwitchSpec = {
  id: 'hob',
  at: { x: -0.06, z: 0.6 },
  reach: 0.45,
  glow: [0.51, 0.69].map((z) => ({ center: { x: -0.58, y: WORKTOP + 0.032, z }, size: { x: 0.1, y: 0.004, z: 0.1 } })),
  color: '#ff5a1f',
}

/** The driver's seat: from anywhere in the cab's free side. */
const HELM = { x: -0.5, z: -0.85, reach: 0.9 }

/** What every layout shares: the shell, the doors, the shower, the kitchen, the hob. */
const COMMON = { ...SHELL, openings: OPENINGS, switches: [HOB], fixtures: [SHOWER_DOOR], helm: HELM }
const COMMON_FURNITURE: FurnitureBox[] = [...SHOWER, ...KITCHEN]
const COMMON_OBSTACLES: InteriorBox[] = [...SHOWER_OBSTACLES, KITCHEN_OBSTACLE, DRIVER]

/**
 * Camper fit-out of the panel van's high-roof body (inner faces ±0.88 m, floor to roof 1.88 m), open
 * to the cab: a sliding door on the right with a window, two rear doors onto a garage under a cross
 * bed, a shower behind the driver's seat, a kitchen run (hob, sink, wall cupboard) facing the sliding
 * door, a wardrobe column behind it. No passenger seat: the walker gets to the wheel past the driver's.
 */
export const CAMPER_FITOUT: InteriorSpec = {
  ...COMMON,
  furniture: [
    ...COMMON_FURNITURE,
    WARDROBE,
    // Cross bed: platform over the garage, mattress, pillow.
    ...part('bed', [
      { kind: 'wood', center: { x: 0, y: BED_TOP - 0.02, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.04, z: 3.05 - BED_FRONT } },
      { kind: 'fabric', center: { x: 0, y: BED_TOP + 0.07, z: 2.4 }, size: { x: 1.72, y: 0.14, z: 1.26 } },
      { kind: 'fabric', center: { x: -0.62, y: BED_TOP + 0.18, z: 2.4 }, size: { x: 0.3, y: 0.08, z: 0.55 } },
    ]),
  ],
  obstacles: [...COMMON_OBSTACLES, WARDROBE_BOX, { center: { x: 0, y: 0.4, z: (BED_FRONT + 3.05) / 2 }, size: { x: 1.76, y: 0.9, z: 3.05 - BED_FRONT } }],
}

/** The garage under the bed: what the van carries, reached by the rear doors. */
// Its floor a little over the room's, the two faces never coplanar.
export const CAMPER_GARAGE: CargoBaySpec = {
  center: { x: 0, y: 0.4, z: 2.41 },
  halfExtents: { x: 0.86, y: 0.4, z: 0.63 },
  maxMass: 400,
  maxVolume: 1.6,
}

/**
 * Dinette across the rear: two benches over lockers and a table by day; by night the cushions and the
 * table go down and a mattress comes up over both (`mode`).
 */
const BENCH_TOP = 0.45
const DINETTE_Z = { from: 1.75, to: 3.05 }
const DINETTE_MID = (DINETTE_Z.from + DINETTE_Z.to) / 2
const DINETTE_LEN = DINETTE_Z.to - DINETTE_Z.from
const DINETTE: FurnitureBox[] = [
  ...[-1, 1].flatMap((side) =>
    part('dinette', [
      { kind: 'wood', center: { x: side * 0.7, y: (FLOOR + BENCH_TOP) / 2, z: DINETTE_MID }, size: { x: 0.36, y: BENCH_TOP - FLOOR, z: DINETTE_LEN } },
      { mode: 'day', kind: 'fabric', center: { x: side * 0.7, y: BENCH_TOP + 0.05, z: DINETTE_MID }, size: { x: 0.34, y: 0.1, z: DINETTE_LEN - 0.04 } },
      { mode: 'day', kind: 'fabric', center: { x: side * 0.84, y: BENCH_TOP + 0.3, z: DINETTE_MID }, size: { x: 0.06, y: 0.4, z: DINETTE_LEN - 0.04 } },
    ]),
  ),
  ...part('dinette', [
    { mode: 'day', kind: 'wood', center: { x: 0, y: 0.72, z: DINETTE_MID }, size: { x: 0.56, y: 0.04, z: 0.8 } },
    { mode: 'day', kind: 'steel', center: { x: 0, y: (FLOOR + 0.72) / 2, z: DINETTE_MID }, size: { x: 0.05, y: 0.72 - FLOOR, z: 0.05 } },
  ]),
  ...part('convert', [
    { mode: 'night', kind: 'wood', center: { x: 0, y: BENCH_TOP, z: DINETTE_MID }, size: { x: 0.4, y: 0.04, z: DINETTE_LEN - 0.04 } },
    { mode: 'night', kind: 'fabric', center: { x: 0, y: BENCH_TOP + 0.1, z: DINETTE_MID }, size: { x: 1.72, y: 0.12, z: DINETTE_LEN - 0.04 } },
    { mode: 'night', kind: 'fabric', center: { x: -0.62, y: BENCH_TOP + 0.22, z: DINETTE_Z.to - 0.3 }, size: { x: 0.3, y: 0.08, z: 0.55 } },
  ]),
]

/** Single bed across the width, then a shelved hold across the rear. */
const BED_1 = { from: 1.55, to: 2.25 }
const BED_1_MID = (BED_1.from + BED_1.to) / 2
const HOLD_FRONT = 2.3
const FRAME: FurnitureBox[] = part(
  'rack',
  [-1, 1].flatMap((side) =>
    [HOLD_FRONT + 0.05, 3.0].map((z): Omit<FurnitureBox, 'part'> => ({ kind: 'steel', center: { x: side * 0.85, y: 0.62, z }, size: { x: 0.04, y: 1.3, z: 0.04 } })),
  ),
)
const RAIL: FurnitureBox[] = part(
  'rack',
  [-1, 1].map((side): Omit<FurnitureBox, 'part'> => ({ kind: 'steel', center: { x: side * 0.85, y: 1.28, z: (HOLD_FRONT + 3.05) / 2 }, size: { x: 0.04, y: 0.04, z: 3.05 - HOLD_FRONT - 0.05 } })),
)

/** Each layout's fit-out weight (kg, all included: the van's bare body is `BARE_MASS`), room and load bay. */
export const CAMPER_LAYOUTS: readonly FitoutLayout[] = [
  { id: 'touring', interior: CAMPER_FITOUT, cargo: CAMPER_GARAGE, mass: 360 },
  {
    id: 'lounge',
    interior: {
      ...COMMON,
      furniture: [...COMMON_FURNITURE, WARDROBE, ...DINETTE],
      obstacles: [
        ...COMMON_OBSTACLES,
        WARDROBE_BOX,
        { center: { x: -0.7, y: 0.2, z: DINETTE_MID }, size: { x: 0.38, y: 0.9, z: DINETTE_LEN } },
        { center: { x: 0.7, y: 0.2, z: DINETTE_MID }, size: { x: 0.38, y: 0.9, z: DINETTE_LEN } },
        // The table by day, the mattress by night: nobody walks between the benches.
        { center: { x: 0, y: 0.4, z: DINETTE_MID }, size: { x: 0.6, y: 0.9, z: DINETTE_LEN } },
      ],
      convert: { at: { x: 0, y: 0.8, z: DINETTE_MID } },
    },
    // The bench lockers, one box under both.
    cargo: { center: { x: 0, y: 0.185, z: DINETTE_MID }, halfExtents: { x: 0.86, y: 0.225, z: DINETTE_LEN / 2 - 0.03 }, maxMass: 250, maxVolume: 0.7 },
    mass: 340,
  },
  {
    id: 'expedition',
    interior: {
      ...COMMON,
      furniture: [
        ...COMMON_FURNITURE,
        ...part('bed', [
          { kind: 'wood', center: { x: 0, y: (FLOOR + BENCH_TOP) / 2, z: BED_1_MID }, size: { x: 1.76, y: BENCH_TOP - FLOOR, z: BED_1.to - BED_1.from } },
          { kind: 'fabric', center: { x: 0, y: BENCH_TOP + 0.07, z: BED_1_MID }, size: { x: 1.72, y: 0.14, z: BED_1.to - BED_1.from - 0.04 } },
          { kind: 'fabric', center: { x: -0.62, y: BENCH_TOP + 0.18, z: BED_1_MID }, size: { x: 0.3, y: 0.08, z: 0.4 } },
        ]),
        ...FRAME,
        ...RAIL,
        ...part('rack', [{ kind: 'steel', center: { x: 0, y: -0.02, z: (HOLD_FRONT + 3.05) / 2 }, size: { x: 1.7, y: 0.02, z: 3.05 - HOLD_FRONT - 0.05 } }]),
      ],
      obstacles: [...COMMON_OBSTACLES, { center: { x: 0, y: 0.2, z: BED_1_MID }, size: { x: 1.76, y: 0.9, z: BED_1.to - BED_1.from } }],
    },
    // No wardrobe, no garage: the rear is a hold, up to the shelving rail.
    cargo: { center: { x: 0, y: 0.6, z: (HOLD_FRONT + 3.05) / 2 }, halfExtents: { x: 0.84, y: 0.64, z: (3.05 - HOLD_FRONT) / 2 - 0.03 }, maxMass: 450, maxVolume: 1.3 },
    mass: 230,
  },
]
