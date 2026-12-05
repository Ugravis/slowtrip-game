import type { CargoBaySpec } from '@/game/cargo'
import type { FixtureDoor, FurnitureBox, InteriorBox, InteriorSpec, OpeningSpec, SwitchSpec } from './interiorSpec'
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
/** Wardrobe in the front left corner, fridge before the door, under the window. */
const WARDROBE = tag('wardrobe', [{ kind: 'wood', center: { x: -0.95, y: (FLOOR + 2.25) / 2, z: -0.1 }, size: { x: 0.5, y: 2.25 - FLOOR, z: 0.8 } }])
const FRIDGE = tag('fridge', [{ kind: 'steel', center: { x: 0.95, y: (FLOOR + 0.95) / 2, z: 1.5 }, size: { x: 0.5, y: 0.95 - FLOOR, z: 0.6 } }])

const KITCHEN_OBSTACLE: InteriorBox = { center: { x: -0.9, y: 0.3, z: 2.3 }, size: { x: 0.6, y: 0.9, z: 1.42 } }
const WARDROBE_OBSTACLE: InteriorBox = { center: { x: -0.95, y: 1, z: -0.1 }, size: { x: 0.5, y: 2.4, z: 0.8 } }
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

/** Shower stalls, 0.9 m square in a right-hand corner: tray, a wall toward the room, a glazed door on the aisle side. */
// Walls stand on the tray, which sits off the floor: no face shared, no z-fighting.
const TRAY_TOP = FLOOR + 0.065
const WALL_TOP = 2.05
const tray = (z: number): Omit<FurnitureBox, 'part'> => ({ kind: 'steel', center: { x: 0.75, y: FLOOR + 0.035, z }, size: { x: 0.88, y: 0.06, z: 0.88 } })
const wall = (z: number): Omit<FurnitureBox, 'part'> => ({ kind: 'wood', center: { x: 0.75, y: (TRAY_TOP + WALL_TOP) / 2, z }, size: { x: 0.9, y: WALL_TOP - TRAY_TOP, z: 0.03 } })
const wallBox = (z: number): InteriorBox => ({ center: { x: 0.75, y: 1, z }, size: { x: 0.9, y: 2.3, z: 0.03 } })
/** Front right: the room's front edge at its back, the wall toward the lounge. */
const SHOWER_FRONT = tag('shower', [
  tray(-0.05),
  wall(0.385),
  { kind: 'steel', center: { x: 1.1, y: 1.9, z: -0.05 }, size: { x: 0.04, y: 0.04, z: 0.2 } },
])
const SHOWER_FRONT_DOOR: FixtureDoor = { id: 'shower', pivot: { x: 0.3, z: -0.45 }, end: { x: 0.3, z: 0.35 }, bottom: -0.15, top: 2.15, swing: -Math.PI / 2 }
const SHOWER_FRONT_OBSTACLE = wallBox(0.385)
/** Rear right. */
const SHOWER_REAR = tag('shower', [
  tray(4.2),
  wall(3.765),
  { kind: 'steel', center: { x: 1.1, y: 1.9, z: 4.2 }, size: { x: 0.04, y: 0.04, z: 0.2 } },
])
const SHOWER_REAR_DOOR: FixtureDoor = { id: 'shower', pivot: { x: 0.3, z: 4.6 }, end: { x: 0.3, z: 3.8 }, bottom: -0.15, top: 2.15, swing: Math.PI / 2 }
const SHOWER_REAR_OBSTACLE = wallBox(3.765)

const COMMON = { ...SHELL, openings: OPENINGS }
const COMMON_FURNITURE: FurnitureBox[] = [...BED, ...KITCHEN, ...WARDROBE, ...FRIDGE]
const COMMON_OBSTACLES: InteriorBox[] = [KITCHEN_OBSTACLE, WARDROBE_OBSTACLE, FRIDGE_OBSTACLE]

/** A bench of `size` at `center`, cushion on it. */
const bench = (cx: number, cz: number, sx: number, sz: number): Omit<FurnitureBox, 'part'>[] => [
  { kind: 'wood', center: { x: cx, y: (FLOOR + 0.25) / 2, z: cz }, size: { x: sx, y: 0.25 - FLOOR, z: sz } },
  { kind: 'fabric', center: { x: cx, y: 0.31, z: cz }, size: { x: sx - 0.02, y: 0.12, z: sz - 0.02 } },
]
const benchBox = (cx: number, cz: number, sx: number, sz: number): InteriorBox => ({ center: { x: cx, y: 0.3, z: cz }, size: { x: sx, y: 0.9, z: sz } })
const table = (cx: number, cz: number, sx: number, sz: number): Omit<FurnitureBox, 'part'>[] => [
  { kind: 'wood', center: { x: cx, y: 0.57, z: cz }, size: { x: sx, y: 0.04, z: sz } },
  { kind: 'steel', center: { x: cx, y: (FLOOR + 0.55) / 2, z: cz }, size: { x: 0.06, y: 0.55 - FLOOR, z: 0.06 } },
]

/**
 * Camper fit-out of the fifth-wheel caravan's living box (outer faces ±1.25 m, rear 4.7 m, its front
 * open above 0.65 m onto the upper deck): a door on the right hinged at its rear edge, between the
 * windows; a kitchen run facing it; a wardrobe front left and a fridge on the right; a shower in the
 * front right corner, a U-shaped lounge across the rear; the bed up on the deck, over the pick-up.
 */
const LIGHT = lightAt(3.4)
export const CARAVAN_FITOUT: InteriorSpec = {
  ...COMMON,
  fixtures: [SHOWER_FRONT_DOOR],
  furniture: [
    ...COMMON_FURNITURE,
    ...SHOWER_FRONT,
    ...tag('lounge', [
      ...bench(0, 4.4, 2.4, 0.5),
      { kind: 'fabric', center: { x: 0, y: 0.66, z: 4.6 }, size: { x: 2.36, y: 0.58, z: 0.1 } },
      ...bench(-0.95, 3.675, 0.5, 0.95),
      ...bench(0.95, 3.675, 0.5, 0.95),
      ...table(0, 3.7, 0.7, 0.6),
    ]),
    LIGHT.furniture,
  ],
  obstacles: [SHOWER_FRONT_OBSTACLE, ...COMMON_OBSTACLES, benchBox(0, 4.4, 2.4, 0.5), benchBox(-0.95, 3.675, 0.5, 0.95), benchBox(0.95, 3.675, 0.5, 0.95), benchBox(0, 3.7, 0.7, 0.6)],
  switches: [HOB, LIGHT.switch],
}

/** Lockers in the lounge's rear bench: what the caravan carries. */
export const CARAVAN_LOCKERS: CargoBaySpec = {
  center: { x: 0, y: 0.04, z: 4.4 },
  halfExtents: { x: 1.15, y: 0.19, z: 0.22 },
  maxMass: 150,
  maxVolume: 0.35,
}

/** Bunks along the left wall for children, a ladder; lockers under the lower one. */
const BUNK_X = -0.875
const BUNKS = tag('bunks', [
  { kind: 'wood', center: { x: BUNK_X, y: (FLOOR + 0.5) / 2, z: 3.9 }, size: { x: 0.65, y: 0.5 - FLOOR, z: 1.5 } },
  { kind: 'fabric', center: { x: BUNK_X, y: 0.56, z: 3.9 }, size: { x: 0.61, y: 0.12, z: 1.46 } },
  { kind: 'wood', center: { x: BUNK_X, y: 1.3, z: 3.9 }, size: { x: 0.65, y: 0.05, z: 1.5 } },
  { kind: 'fabric', center: { x: BUNK_X, y: 1.38, z: 3.9 }, size: { x: 0.61, y: 0.1, z: 1.46 } },
  { kind: 'steel', center: { x: -0.54, y: 0.9, z: 3.2 }, size: { x: 0.04, y: 1.9, z: 0.04 } },
  { kind: 'steel', center: { x: -0.54, y: 0.9, z: 4.6 }, size: { x: 0.04, y: 1.9, z: 0.04 } },
])
/** A corner seat with a small table in the front right corner. */
const CORNER = tag('corner', [...bench(0.95, 0, 0.5, 1.0), { kind: 'fabric', center: { x: 1.15, y: 0.66, z: 0 }, size: { x: 0.1, y: 0.58, z: 0.96 } }, ...table(0.4, 0, 0.6, 0.5)])

/** Expedition: a shelving frame over the whole rear, a floor mat, a rail. */
const FRAME = tag('rack', [
  ...[-1.15, 1.15].flatMap((x) => [3.3, 4.6].map((z): Omit<FurnitureBox, 'part'> => ({ kind: 'steel', center: { x, y: 0.5, z }, size: { x: 0.04, y: 1.3, z: 0.04 } }))),
  ...[-1.15, 1.15].map((x): Omit<FurnitureBox, 'part'> => ({ kind: 'steel', center: { x, y: 1.14, z: 3.95 }, size: { x: 0.04, y: 0.04, z: 1.34 } })),
  { kind: 'steel', center: { x: 0, y: FLOOR + 0.015, z: 3.95 }, size: { x: 2.3, y: 0.01, z: 1.34 } },
])
const EXPEDITION_LIGHT = lightAt(2.3)

/** Each layout's fit-out weight (kg, all included: the caravan's bare box is `BARE_MASS`), room and lockers. */
export const CARAVAN_LAYOUTS: readonly FitoutLayout[] = [
  { id: 'lounge', interior: CARAVAN_FITOUT, cargo: CARAVAN_LOCKERS, mass: 380 },
  {
    id: 'bunks',
    interior: {
      ...COMMON,
      fixtures: [SHOWER_REAR_DOOR],
      furniture: [...COMMON_FURNITURE, ...SHOWER_REAR, ...BUNKS, ...CORNER, LIGHT.furniture],
      obstacles: [
        SHOWER_REAR_OBSTACLE,
        ...COMMON_OBSTACLES,
        { center: { x: BUNK_X, y: 0.8, z: 3.9 }, size: { x: 0.7, y: 1.9, z: 1.5 } },
        benchBox(0.95, 0, 0.5, 1.0),
        benchBox(0.4, 0, 0.6, 0.5),
      ],
      switches: [HOB, LIGHT.switch],
    },
    cargo: { center: { x: BUNK_X, y: 0.04, z: 3.9 }, halfExtents: { x: 0.3, y: 0.19, z: 0.7 }, maxMass: 120, maxVolume: 0.35 },
    mass: 440,
  },
  {
    id: 'expedition',
    interior: {
      ...COMMON,
      fixtures: [SHOWER_FRONT_DOOR],
      furniture: [...COMMON_FURNITURE, ...SHOWER_FRONT, ...FRAME, EXPEDITION_LIGHT.furniture],
      obstacles: [SHOWER_FRONT_OBSTACLE, ...COMMON_OBSTACLES],
      switches: [HOB, EXPEDITION_LIGHT.switch],
    },
    // The whole rear is a trunk, up to the rail.
    cargo: { center: { x: 0, y: 0.43, z: 3.95 }, halfExtents: { x: 1.1, y: 0.6, z: 0.65 }, maxMass: 500, maxVolume: 2.6 },
    mass: 360,
  },
]
