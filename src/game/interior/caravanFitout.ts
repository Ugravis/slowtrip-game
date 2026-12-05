import type { CargoBaySpec } from '@/game/cargo'
import type { FurnitureBox, InteriorBox, InteriorSpec, OpeningSpec, SwitchSpec } from './interiorSpec'
import type { FitoutLayout } from './layouts'

const FLOOR = -0.17
const CEILING = 2.25
const WORKTOP = FLOOR + 0.82
/** The upper deck's floor, over the pick-up's bed: the bedroom. */
const LOFT = 0.7

const SHELL = { floor: FLOOR, ceiling: CEILING, min: { x: -1.2, z: -0.5 }, max: { x: 1.2, z: 4.65 }, outer: { left: -1.25, right: 1.25, rear: 4.7 } }

const OPENINGS: OpeningSpec[] = [
  {
    id: 'entry',
    wall: 'right',
    from: 1.9,
    to: 2.6,
    bottom: -0.22,
    top: 1.85,
    leaves: [{ kind: 'hinge', from: 1.9, to: 2.6, hinge: 'to', angle: Math.PI / 2 }],
  },
]

const tag = (part: string, boxes: Omit<FurnitureBox, 'part'>[]): FurnitureBox[] => boxes.map((b) => ({ ...b, part }))

/** The bed on the upper deck, pillows at its front: in every layout. */
const BED = tag('bed', [
  { kind: 'fabric', center: { x: 0, y: LOFT + 0.09, z: -1.65 }, size: { x: 2.3, y: 0.18, z: 2.0 } },
  { kind: 'fabric', center: { x: -0.5, y: LOFT + 0.23, z: -2.45 }, size: { x: 0.6, y: 0.1, z: 0.3 } },
  { kind: 'fabric', center: { x: 0.5, y: LOFT + 0.23, z: -2.45 }, size: { x: 0.6, y: 0.1, z: 0.3 } },
])
/** Kitchen run on the left: base units, worktop, hob, sink and tap, wall cupboard. */
const KITCHEN = tag('kitchen', [
  { kind: 'wood', center: { x: -0.91, y: (FLOOR + WORKTOP - 0.04) / 2, z: 2.3 }, size: { x: 0.58, y: WORKTOP - 0.04 - FLOOR, z: 1.4 } },
  { kind: 'wood', center: { x: -0.89, y: WORKTOP - 0.02, z: 2.3 }, size: { x: 0.62, y: 0.04, z: 1.42 } },
  { kind: 'hob', center: { x: -0.9, y: WORKTOP + 0.01, z: 1.95 }, size: { x: 0.42, y: 0.02, z: 0.36 } },
  { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.025, z: 1.86 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.025, z: 2.04 }, size: { x: 0.12, y: 0.01, z: 0.12 } },
  { kind: 'steel', center: { x: -0.9, y: WORKTOP + 0.01, z: 2.6 }, size: { x: 0.36, y: 0.02, z: 0.34 } },
  { kind: 'steel', center: { x: -1.14, y: WORKTOP + 0.1, z: 2.6 }, size: { x: 0.03, y: 0.2, z: 0.03 } },
  { kind: 'wood', center: { x: -1.03, y: 1.93, z: 2.3 }, size: { x: 0.34, y: 0.6, z: 1.4 } },
])
/** Wardrobe in the front right corner, fridge before the door, under the window. */
const WARDROBE = tag('wardrobe', [{ kind: 'wood', center: { x: 0.95, y: (FLOOR + 2.25) / 2, z: -0.1 }, size: { x: 0.5, y: 2.25 - FLOOR, z: 0.8 } }])
const FRIDGE = tag('fridge', [{ kind: 'steel', center: { x: 0.95, y: (FLOOR + 0.95) / 2, z: 1.5 }, size: { x: 0.5, y: 0.95 - FLOOR, z: 0.6 } }])

const KITCHEN_OBSTACLE: InteriorBox = { center: { x: -0.9, y: 0.3, z: 2.3 }, size: { x: 0.6, y: 0.9, z: 1.42 } }
const WARDROBE_OBSTACLE: InteriorBox = { center: { x: 0.95, y: 1, z: -0.1 }, size: { x: 0.5, y: 2.4, z: 0.8 } }
const FRIDGE_OBSTACLE: InteriorBox = { center: { x: 0.95, y: 0.4, z: 1.5 }, size: { x: 0.5, y: 1.1, z: 0.6 } }

const HOB: SwitchSpec = {
  id: 'hob',
  at: { x: -0.38, z: 1.95 },
  reach: 0.45,
  glow: [1.86, 2.04].map((z) => ({ center: { x: -0.9, y: WORKTOP + 0.032, z }, size: { x: 0.1, y: 0.004, z: 0.1 } })),
  color: '#ff5a1f',
}
const lightAt = (z: number): { furniture: FurnitureBox; switch: SwitchSpec } => ({
  furniture: { kind: 'steel', center: { x: 0, y: CEILING - 0.02, z }, size: { x: 0.5, y: 0.04, z: 0.5 }, part: 'light' },
  switch: {
    id: 'light',
    at: { x: 0.5, z },
    reach: 0.6,
    glow: [{ center: { x: 0, y: CEILING - 0.045, z }, size: { x: 0.44, y: 0.01, z: 0.44 } }],
    color: '#fff4d6',
  },
})
const LOUNGE_LIGHT = lightAt(3.2)

/**
 * Camper fit-out of the fifth-wheel caravan's living box (outer faces ±1.25 m, rear 4.7 m, its front
 * open above 0.65 m onto the upper deck): a door on the right hinged at its rear edge, between the
 * windows; a kitchen run facing it; a wardrobe and a fridge on the right; a lounge across the rear;
 * the bed up on the deck, over the pick-up.
 */
export const CARAVAN_FITOUT: InteriorSpec = {
  ...SHELL,
  openings: OPENINGS,
  furniture: [
    ...BED,
    ...KITCHEN,
    ...WARDROBE,
    ...FRIDGE,
    // Lounge across the rear: bench, cushion, backrest; a table on one leg.
    ...tag('lounge', [
      { kind: 'wood', center: { x: 0, y: (FLOOR + 0.25) / 2, z: 4.4 }, size: { x: 2.4, y: 0.25 - FLOOR, z: 0.5 } },
      { kind: 'fabric', center: { x: 0, y: 0.31, z: 4.4 }, size: { x: 2.36, y: 0.12, z: 0.48 } },
      { kind: 'fabric', center: { x: 0, y: 0.66, z: 4.6 }, size: { x: 2.36, y: 0.58, z: 0.1 } },
      { kind: 'wood', center: { x: 0, y: 0.57, z: 3.75 }, size: { x: 0.9, y: 0.04, z: 0.6 } },
      { kind: 'steel', center: { x: 0, y: (FLOOR + 0.55) / 2, z: 3.75 }, size: { x: 0.06, y: 0.55 - FLOOR, z: 0.06 } },
    ]),
    LOUNGE_LIGHT.furniture,
  ],
  obstacles: [
    KITCHEN_OBSTACLE,
    WARDROBE_OBSTACLE,
    FRIDGE_OBSTACLE,
    { center: { x: 0, y: 0.3, z: 4.4 }, size: { x: 2.4, y: 0.9, z: 0.5 } },
    { center: { x: 0, y: 0.3, z: 3.75 }, size: { x: 0.9, y: 0.9, z: 0.6 } },
  ],
  switches: [HOB, LOUNGE_LIGHT.switch],
}

/** Lockers in the lounge's bench: what the caravan carries. */
export const CARAVAN_LOCKERS: CargoBaySpec = {
  center: { x: 0, y: 0.04, z: 4.4 },
  halfExtents: { x: 1.15, y: 0.19, z: 0.22 },
  maxMass: 150,
  maxVolume: 0.35,
}

/** Bunks across the rear: two berths one over the other, a ladder, a curtain rail; lockers under the lower one. */
const BUNK_LIGHT = lightAt(3.6)
const BUNKS = tag('bunks', [
  { kind: 'wood', center: { x: 0, y: (FLOOR + 0.5) / 2, z: 4.2 }, size: { x: 2.36, y: 0.5 - FLOOR, z: 0.9 } },
  { kind: 'fabric', center: { x: 0, y: 0.56, z: 4.2 }, size: { x: 2.3, y: 0.12, z: 0.86 } },
  { kind: 'wood', center: { x: 0, y: 1.3, z: 4.2 }, size: { x: 2.36, y: 0.05, z: 0.9 } },
  { kind: 'fabric', center: { x: 0, y: 1.38, z: 4.2 }, size: { x: 2.3, y: 0.1, z: 0.86 } },
  { kind: 'steel', center: { x: -1.14, y: 0.9, z: 3.73 }, size: { x: 0.04, y: 1.9, z: 0.04 } },
  { kind: 'steel', center: { x: 1.14, y: 0.9, z: 3.73 }, size: { x: 0.04, y: 1.9, z: 0.04 } },
])

/** Rear washroom: a shower stall in the right corner, a toilet and a basin facing it, a small seat along the left wall. */
const WASHROOM = tag('washroom', [
  { kind: 'steel', center: { x: 0.75, y: FLOOR + 0.03, z: 4.2 }, size: { x: 0.9, y: 0.06, z: 0.9 } },
  { kind: 'wood', center: { x: 0.3, y: 0.95, z: 4.2 }, size: { x: 0.03, y: 2.0, z: 0.9 } },
  { kind: 'wood', center: { x: 0.75, y: 0.95, z: 3.75 }, size: { x: 0.9, y: 2.0, z: 0.03 } },
  { kind: 'steel', center: { x: 1.1, y: 1.9, z: 4.2 }, size: { x: 0.04, y: 0.04, z: 0.2 } },
])
const TOILET = tag('toilet', [
  { kind: 'steel', center: { x: -0.85, y: (FLOOR + 0.4) / 2, z: 4.4 }, size: { x: 0.4, y: 0.4 - FLOOR, z: 0.5 } },
  { kind: 'wood', center: { x: -0.35, y: (FLOOR + 0.85) / 2, z: 4.45 }, size: { x: 0.5, y: 0.85 - FLOOR, z: 0.4 } },
  { kind: 'steel', center: { x: -0.35, y: 0.87, z: 4.45 }, size: { x: 0.34, y: 0.04, z: 0.3 } },
])
const SEAT = tag('lounge', [
  { kind: 'wood', center: { x: -1.0, y: (FLOOR + 0.3) / 2, z: 3.5 }, size: { x: 0.4, y: 0.3 - FLOOR, z: 0.9 } },
  { kind: 'fabric', center: { x: -1.0, y: 0.36, z: 3.5 }, size: { x: 0.38, y: 0.12, z: 0.86 } },
])

export const CARAVAN_LAYOUTS: readonly FitoutLayout[] = [
  { id: 'lounge', interior: CARAVAN_FITOUT, cargo: CARAVAN_LOCKERS, mass: 0 },
  {
    id: 'bunks',
    interior: {
      ...SHELL,
      openings: OPENINGS,
      furniture: [...BED, ...KITCHEN, ...WARDROBE, ...FRIDGE, ...BUNKS, BUNK_LIGHT.furniture],
      obstacles: [KITCHEN_OBSTACLE, WARDROBE_OBSTACLE, FRIDGE_OBSTACLE, { center: { x: 0, y: 0.8, z: 4.2 }, size: { x: 2.4, y: 1.9, z: 0.9 } }],
      switches: [HOB, BUNK_LIGHT.switch],
    },
    cargo: { center: { x: 0, y: 0.04, z: 4.2 }, halfExtents: { x: 1.15, y: 0.19, z: 0.4 }, maxMass: 120, maxVolume: 0.5 },
    mass: 70,
  },
  {
    id: 'washroom',
    interior: {
      ...SHELL,
      openings: OPENINGS,
      furniture: [...BED, ...KITCHEN, ...WARDROBE, ...FRIDGE, ...WASHROOM, ...TOILET, ...SEAT, LOUNGE_LIGHT.furniture],
      obstacles: [
        KITCHEN_OBSTACLE,
        WARDROBE_OBSTACLE,
        FRIDGE_OBSTACLE,
        { center: { x: 0.75, y: 0.9, z: 4.2 }, size: { x: 0.9, y: 2.0, z: 0.9 } },
        { center: { x: -0.85, y: 0.2, z: 4.4 }, size: { x: 0.4, y: 0.6, z: 0.5 } },
        { center: { x: -0.35, y: 0.4, z: 4.45 }, size: { x: 0.5, y: 1.0, z: 0.4 } },
        { center: { x: -1.0, y: 0.1, z: 3.5 }, size: { x: 0.4, y: 0.5, z: 0.9 } },
      ],
      switches: [HOB, LOUNGE_LIGHT.switch],
    },
    cargo: { center: { x: -1.0, y: 0.04, z: 3.5 }, halfExtents: { x: 0.19, y: 0.19, z: 0.42 }, maxMass: 50, maxVolume: 0.12 },
    mass: 110,
  },
]
