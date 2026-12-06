import type { Vec3 } from '@/game/core/math'
import type { BodyVolume, IndependentSpec, VehicleTuning } from '@/game/vehicle'
import type { CouplerSpec } from './hitch'
import { CARAVAN_FITOUT, CARAVAN_LOCKERS } from '@/game/interior/caravanFitout'

export type TrailerId = 'compact' | 'utility' | 'drawbar' | 'lowSemi' | 'highSemi' | 'carTrailer' | 'lowboy' | 'flatbed' | 'caravan'

/** How the trailer is drawn on top of its body volumes. */
export type TrailerLook = 'openBed' | 'tarp' | 'curtain' | 'boxVan' | 'tanker' | 'carRails' | 'lowboy' | 'flatbed' | 'caravan'

/**
 * A carrier's loading ramps, one per wheel track, hinged across the deck's tail. `flip`: one plank,
 * stowed upright. `slide`: stowed flat under the deck, slid out backward, then tilted down.
 */
export interface RampSpec {
  kind: 'flip' | 'slide'
  /** Hinge line, chassis space: the deck's top at its tail. */
  hinge: { y: number; z: number }
  length: number
  /** Center x of each ramp, chassis space. */
  lanes: number[]
  width: number
  thickness: number
  /** Steepest the ramps tilt down from the deck, in radians: past it their tips hang above the ground. */
  maxAngle: number
}

/** Fixed ramps between two deck levels, one per wheel track: from `low` up to `high` (chassis space, deck tops). */
export interface StepRampSpec {
  low: { y: number; z: number }
  high: { y: number; z: number }
  lanes: number[]
  width: number
  thickness: number
}

/** A trailer that carries vehicles: they drive up its ramps onto the deck and are strapped there. */
export interface CarrierSpec {
  /** Indices of the `body` volumes vehicles drive on (the wheel probes see them, see `DECK_GROUP`). */
  deck: number[]
  /** Rated payload, in kg: more can be strapped on, the trailer then rides overloaded. */
  capacity: number
  ramps: RampSpec
  /** Fixed ramps up to a higher deck (a gooseneck's). */
  steps?: StepRampSpec
}

/** How far a slide ramp stows under the deck's tail: one deck depth and a ramp's thickness down. */
export const slideDepth = (c: CarrierSpec, body: readonly BodyVolume[]): number =>
  body[c.deck[c.deck.length - 1]!]!.halfExtents.y * 2 + c.ramps.thickness

/** Center, half extents and tilt about +X (positive points +Z down) of a step ramp's plank, chassis space. */
export const stepRampBox = (s: StepRampSpec): { y: number; z: number; halfLength: number; tilt: number } => {
  const dz = s.low.z - s.high.z
  const dy = s.high.y - s.low.y
  const tilt = Math.atan2(dy, dz)
  // The plank's top runs from one deck top to the other: its center half a thickness under that line.
  return {
    y: (s.low.y + s.high.y) / 2 - (s.thickness / 2) * Math.cos(tilt),
    z: (s.low.z + s.high.z) / 2 - (s.thickness / 2) * Math.sin(tilt),
    halfLength: Math.hypot(dz, dy) / 2,
    tilt,
  }
}

/**
 * A trailer is an engineless vehicle: the independent-suspension simulation with no driven nor
 * steered axle, its brakes worked by the towing vehicle's pedal. Chassis space as for vehicles
 * (+Y up, forward -Z toward the coupler).
 */
export interface TrailerSpec extends IndependentSpec {
  coupler: CouplerSpec
  /**
   * Jockey wheel or landing legs: what holds the front up once uncoupled. Colliders, switched off
   * while coupled (cranked up).
   */
  stands: BodyVolume[]
  look: TrailerLook
  /** Tail lamps: their spread and height at the body's rear face (see `VehicleSpecBase.tailLamps`). */
  tailLamps: { x: number; y: number }
  /** A tanker's load, in kg: always full, part of `mass` (no room for goods). */
  liquid?: number
  /** A vehicle carrier: its deck and ramps. */
  carrier?: CarrierSpec
}

export interface TrailerDefinition {
  spec: TrailerSpec
  tuning: VehicleTuning
}

/** No engine: the gearbox and tank a vehicle spec needs, never used. */
const NO_ENGINE = {
  gearbox: { ratios: [1], idleRpm: 600, peakRpm: 1500, maxRpm: 2000, lowRange: false, converterRatio: 1 },
  driveline: { allWheelDrive: false, diffLock: false },
  fuel: { capacity: 0, idleFlow: 0, fullFlow: 0, fillRate: 1, tanks: [], filler: { x: 0, y: 0, z: 0 } },
  towPoints: [],
  engine: { center: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 }, bay: { center: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 } } },
}

/** Unbraked coasting, a free-rolling steerless wheel set: what a trailer's tuning shares. */
const TRAILER_DRIVE = {
  frictionSlip: 1.2,
  sideFriction: 1,
  engineForce: 0,
  maxSpeed: 30,
  reverseRatio: 0.5,
  reverseSpeed: 6,
  lowRangeRatio: 1,
  maxSteer: 0,
  highSpeedSteer: 1,
  steerFadeSpeed: 20,
  steerRate: 1,
}

/**
 * Share of the trailer's weight its own wheels carry at rest, the coupler taking the rest: the
 * lever rule between the coupler and the middle of the axle group.
 */
export const wheelShare = (spec: { coupler: CouplerSpec; centerOfMass: Vec3; axles: { z: number }[] }): number => {
  const axle = spec.axles.reduce((s, a) => s + a.z, 0) / spec.axles.length
  return (spec.centerOfMass.z - spec.coupler.mount.z) / (axle - spec.coupler.mount.z)
}

/**
 * Static load on the coupler, in kg, with `payload` kg of goods centered at `center` (chassis
 * space): the lever rule again, with the loaded center of mass.
 */
export const couplerLoad = (spec: TrailerSpec, payload: number, center: Vec3): number => {
  const total = spec.mass + payload
  const z = (spec.mass * spec.centerOfMass.z + payload * center.z) / total
  return total * Math.min(1, Math.max(0, 1 - wheelShare({ ...spec, centerOfMass: { ...spec.centerOfMass, z } })))
}

type TrailerShape = Omit<TrailerSpec, keyof typeof NO_ENGINE | 'kind' | 'springScales' | 'wheelBase'>

/** Fills in the engineless parts, and springs rated for the share of the weight the wheels carry. */
const trailer = (shape: TrailerShape): TrailerSpec => {
  const share = wheelShare(shape)
  const axle = shape.axles.reduce((s, a) => s + a.z, 0) / shape.axles.length
  return {
    ...NO_ENGINE,
    ...shape,
    kind: 'independent',
    wheelBase: axle - shape.coupler.mount.z,
    springScales: shape.axles.map(() => share),
  }
}

const axle = (z: number) => ({ z, steer: 0, driven: false })

export const TRAILERS: Record<TrailerId, TrailerDefinition> = {
  // Small single-axle luggage trailer, open bed: cars, vans and 4x4s on a tow ball. Level at rest, its
  // coupler sits at the standard ball height (`BALL_HEIGHT`): the chassis rides about 0.48 m up.
  compact: {
    spec: trailer({
      name: 'Compact trailer',
      look: 'openBed',
      // Under the bed's tail.
      tailLamps: { x: 0.55, y: 0.06 },
      coupler: { kind: 'ball', mount: { x: 0, y: -0.03, z: -2.1 } },
      mass: 250,
      // A little ahead of the axle: some weight on the ball keeps it from swaying.
      centerOfMass: { x: 0, y: 0.15, z: -0.15 },
      body: [
        // Bed and its sides.
        { halfExtents: { x: 0.65, y: 0.22, z: 1.05 }, center: { x: 0, y: 0.22, z: 0 } },
        // A-frame drawbar.
        { halfExtents: { x: 0.06, y: 0.04, z: 0.55 }, center: { x: 0, y: -0.03, z: -1.55 } },
      ],
      // Jockey wheel just behind the coupler.
      stands: [{ halfExtents: { x: 0.06, y: 0.05, z: 0.06 }, center: { x: 0, y: -0.38, z: -1.75 } }],
      cargo: { center: { x: 0, y: 0.23, z: 0 }, halfExtents: { x: 0.6, y: 0.21, z: 1 }, maxMass: 500, maxVolume: 0.9 },
      axles: [axle(0.1)],
      track: 1.55,
      wheelRadius: 0.29,
      wheelWidth: 0.165,
      mountHeight: 0.05,
      springSpacing: 0.6,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      // Rated for a full bed: stiff when empty (about 6 cm of sag on its two springs).
      stiffness: 80,
      compression: 3.1,
      relaxation: 4.5,
      restLength: 0.3,
      maxTravel: 0.12,
      antiRoll: 10,
      // High, like the trailers below: on a short track behind a cornering vehicle, a low one tips it over.
      rollCenter: 0.45,
      brake: 20,
      handbrake: 50,
      coastBrake: 0.2,
    },
  },
  // Tarped tandem-axle utility trailer on a drawbar eye: pintle hooks of utility vans, 4x4s and trucks. Level at
  // rest, its eye sits at a combined hitch's pintle height (`BALL_HEIGHT` + `COMBINED_HOOK_OFFSET`): the chassis rides
  // about 0.54 m up.
  utility: {
    spec: trailer({
      name: 'Utility trailer',
      look: 'tarp',
      // Under the deck's tail.
      tailLamps: { x: 0.85, y: 0.28 },
      // Height-adjustable drawbar: level behind trucks' higher pintle hooks too (up to about 0.98 m).
      coupler: { kind: 'hook', mount: { x: 0, y: -0.01, z: -3.3 }, drawbarRange: 0.45 },
      mass: 750,
      // Empty: the frame and axles, low down. A load raises it (see `chassisMass`).
      centerOfMass: { x: 0, y: 0.3, z: -0.2 },
      body: [
        // Deck above the wheels and its tarp.
        { halfExtents: { x: 1.0, y: 0.8, z: 1.9 }, center: { x: 0, y: 1.0, z: 0 } },
        // Drawbar.
        { halfExtents: { x: 0.08, y: 0.06, z: 0.7 }, center: { x: 0, y: -0.01, z: -2.6 } },
      ],
      stands: [{ halfExtents: { x: 0.07, y: 0.05, z: 0.07 }, center: { x: 0, y: -0.48, z: -2.9 } }],
      cargo: { center: { x: 0, y: 1.0, z: 0 }, halfExtents: { x: 0.92, y: 0.75, z: 1.8 }, maxMass: 2000, maxVolume: 7 },
      axles: [axle(0), axle(0.9)],
      track: 1.75,
      wheelRadius: 0.36,
      wheelWidth: 0.2,
      mountHeight: 0.05,
      springSpacing: 0.7,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 35,
      compression: 2.1,
      relaxation: 3,
      restLength: 0.3,
      maxTravel: 0.14,
      antiRoll: 20,
      rollCenter: 0.75,
      brake: 50,
      handbrake: 120,
      coastBrake: 0.5,
    },
  },
  // 7.6 m curtain-sider drawbar trailer, tandem axles under the middle of the box, behind a rigid truck's hook. Its
  // 2.3 m drawbar runs under the truck's box (the eye ends 1.25 m ahead of the truck's tail). Level at rest: the floor
  // rides about 1.1 m up, like the truck's, the eye about 0.7 m.
  drawbar: {
    spec: trailer({
      name: 'Drawbar trailer',
      look: 'curtain',
      // On the rear bumper, under the floor.
      tailLamps: { x: 1.1, y: -0.12 },
      coupler: { kind: 'hook', mount: { x: 0, y: -0.4, z: -6.1 }, drawbarRange: 0.3 },
      mass: 5200,
      // Empty: the frame and floor, low down, a little ahead of the axles: some weight on the hook.
      centerOfMass: { x: 0, y: 0.5, z: 0 },
      body: [
        // Box, floor to roof at 4 m.
        { halfExtents: { x: 1.28, y: 1.425, z: 3.8 }, center: { x: 0, y: 1.475, z: 0 } },
        // Drawbar, box nose to eye.
        { halfExtents: { x: 0.08, y: 0.06, z: 1.15 }, center: { x: 0, y: -0.39, z: -4.95 } },
      ],
      // Jockey wheel under the drawbar, cranked down to the ground.
      stands: [{ halfExtents: { x: 0.07, y: 0.05, z: 0.07 }, center: { x: 0, y: -1.07, z: -5.4 } }],
      cargo: { center: { x: 0, y: 1.475, z: 0 }, halfExtents: { x: 1.22, y: 1.38, z: 3.75 }, maxMass: 12000, maxVolume: 50 },
      // Tandem a little behind the middle of the box.
      axles: [axle(-0.375), axle(0.975)],
      track: 2,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      mountHeight: -0.27,
      springSpacing: 0.65,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 45,
      compression: 2.7,
      relaxation: 3.7,
      restLength: 0.4,
      maxTravel: 0.15,
      antiRoll: 30,
      // Near the floor: a tall box behind a cornering truck.
      rollCenter: 1.6,
      rollAssist: 60,
      brake: 520,
      handbrake: 1200,
      coastBrake: 2,
    },
  },
  // 12 m box-van semitrailer, kingpin about 1.1 m up: low fifth wheels. Its nose reaches 1.95 m past the
  // kingpin, well over the tractor's frame, and still clears the 4x2's cab by about 0.2 m when it swings
  // round at a right angle.
  lowSemi: {
    spec: trailer({
      name: 'Box semitrailer',
      look: 'boxVan',
      // On the rear bumper, under the floor.
      tailLamps: { x: 1, y: -0.12 },
      // Kingpin plate under the floor's front; the origin sits on the floor's underside.
      coupler: { kind: 'fifthLow', mount: { x: 0, y: -0.02, z: -4.05 } },
      mass: 6500,
      // Empty: the frame and floor, low down.
      centerOfMass: { x: 0, y: 0.5, z: 0.5 },
      body: [{ halfExtents: { x: 1.25, y: 1.3, z: 6 }, center: { x: 0, y: 1.35, z: 0 } }],
      // Landing legs, cranked down to the ground behind the tractors' tails.
      stands: [-0.95, 0.95].map((x) => ({ halfExtents: { x: 0.1, y: 0.05, z: 0.14 }, center: { x, y: -1.07, z: -1.9 } })),
      cargo: { center: { x: 0, y: 1.35, z: 0 }, halfExtents: { x: 1.2, y: 1.25, z: 5.9 }, maxMass: 24000, maxVolume: 70 },
      axles: [axle(3.3), axle(4.6)],
      track: 2,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      // Hangers below the frame: the floor rides about 1.1 m up.
      mountHeight: -0.27,
      springSpacing: 0.65,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 45,
      compression: 2.7,
      relaxation: 3.7,
      restLength: 0.4,
      maxTravel: 0.15,
      antiRoll: 30,
      // Near the floor: the fifth wheel hands the trailer's roll to the tractor, which would tip over with it.
      rollCenter: 1.6,
      // See the tractors' `rollAssist`.
      rollAssist: 60,
      brake: 900,
      handbrake: 2000,
      coastBrake: 3,
    },
  },
  // Tanker semitrailer, kingpin about 1.4 m up: high fifth wheels. Always full of diesel (26 m³, 22 t): no room for goods.
  highSemi: {
    spec: trailer({
      name: 'Tanker semitrailer',
      look: 'tanker',
      // On the rear underrun bar, about 1 m up.
      tailLamps: { x: 0.9, y: -0.42 },
      coupler: { kind: 'fifthHigh', mount: { x: 0, y: -0.02, z: -4.6 } },
      // 7.5 t empty, and its load.
      mass: 7500 + 22000,
      liquid: 22000,
      // The frame and shell low, the diesel up in the tank.
      centerOfMass: { x: 0, y: 1.15, z: 0.3 },
      body: [
        // Subframe under the tank, from the kingpin plate back.
        { halfExtents: { x: 0.5, y: 0.1, z: 5.6 }, center: { x: 0, y: 0.1, z: 0 } },
        // The tank, boxed.
        { halfExtents: { x: 1.2, y: 1.1, z: 5.2 }, center: { x: 0, y: 1.3, z: 0.3 } },
      ],
      stands: [-0.9, 0.9].map((x) => ({ halfExtents: { x: 0.1, y: 0.05, z: 0.14 }, center: { x, y: -1.37, z: -2.4 } })),
      axles: [axle(3), axle(4.3)],
      track: 2,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      mountHeight: -0.57,
      springSpacing: 0.65,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 45,
      compression: 2.7,
      relaxation: 3.7,
      restLength: 0.4,
      maxTravel: 0.15,
      antiRoll: 30,
      // Higher still: the full tank's weight sits high.
      rollCenter: 1.9,
      rollAssist: 60,
      // Rated for the full tank.
      brake: 1100,
      handbrake: 2400,
      coastBrake: 3,
    },
  },
  // Single-axle car transporter on a tow ball: two perforated rails between the wheels, ramps slid out from under
  // their tails. Level at rest, the rails ride about 0.5 m up, its coupler at the standard ball height.
  carTrailer: {
    spec: trailer({
      name: 'Car transporter',
      look: 'carRails',
      // On posts at the rails' tails.
      tailLamps: { x: 0.95, y: -0.1 },
      coupler: { kind: 'ball', mount: { x: 0, y: -0.05, z: -3.15 } },
      mass: 450,
      centerOfMass: { x: 0, y: -0.1, z: -0.1 },
      body: [
        // The rails: what the cars drive on, out to the wheels' suspension.
        ...[-0.725, 0.725].map((x) => ({ halfExtents: { x: 0.275, y: 0.03, z: 2 }, center: { x, y: -0.03, z: 0.1 } })),
        // Frame under the rails.
        { halfExtents: { x: 1, y: 0.06, z: 2 }, center: { x: 0, y: -0.12, z: 0.1 } },
        // A-frame drawbar.
        { halfExtents: { x: 0.06, y: 0.04, z: 0.6 }, center: { x: 0, y: -0.05, z: -2.5 } },
      ],
      stands: [{ halfExtents: { x: 0.06, y: 0.05, z: 0.06 }, center: { x: 0, y: -0.45, z: -2.8 } }],
      axles: [axle(0.2)],
      // Wide: the wheels and their fenders outside the rails.
      track: 2.2,
      wheelRadius: 0.29,
      wheelWidth: 0.185,
      mountHeight: 0.04,
      springSpacing: 0.6,
      carrier: {
        deck: [0, 1],
        capacity: 1500,
        ramps: { kind: 'slide', hinge: { y: 0, z: 2.1 }, length: 1.6, lanes: [-0.725, 0.725], width: 0.55, thickness: 0.05, maxAngle: 0.7 },
      },
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 80,
      compression: 3.1,
      relaxation: 4.5,
      restLength: 0.3,
      maxTravel: 0.12,
      antiRoll: 15,
      rollCenter: 0.5,
      brake: 40,
      handbrake: 100,
      coastBrake: 0.3,
    },
  },
  // 13 m semi-low-loader on a high fifth wheel: a gooseneck over the tractor, then a 9.1 m deck about 1 m up, three
  // axles under its rear (1.33 m apart), a ramp tilted down from upright at its tail per wheel track. Proportions from
  // the reference drawing (kingpin 8 m ahead of the middle axle, 1.25 m behind the nose). Low: little ground clearance.
  lowboy: {
    spec: trailer({
      name: 'Gooseneck low-loader',
      look: 'lowboy',
      // Under the deck's tail.
      tailLamps: { x: 1.05, y: -0.1 },
      // Kingpin under the gooseneck's nose; the origin sits on the deck's top.
      coupler: { kind: 'fifthHigh', mount: { x: 0, y: 0.42, z: -5 } },
      mass: 11000,
      centerOfMass: { x: 0, y: -0.15, z: 0.8 },
      body: [
        // Gooseneck, over the tractor, out to the neck: one floor.
        { halfExtents: { x: 1.25, y: 0.11, z: 1.95 }, center: { x: 0, y: 0.53, z: -4.3 } },
        // Its neck, under it down to the deck.
        { halfExtents: { x: 1.1, y: 0.21, z: 0.3 }, center: { x: 0, y: 0.21, z: -2.65 } },
        // Deck: what the vehicles drive on.
        { halfExtents: { x: 1.275, y: 0.06, z: 4.55 }, center: { x: 0, y: -0.06, z: 2.2 } },
        // Frame under the deck, between the wheels.
        { halfExtents: { x: 0.45, y: 0.15, z: 4.475 }, center: { x: 0, y: -0.27, z: 2.125 } },
      ],
      // Landing legs under the neck, behind the tractor's tail.
      stands: [-0.95, 0.95].map((x) => ({ halfExtents: { x: 0.1, y: 0.05, z: 0.14 }, center: { x, y: -0.95, z: -2.7 } })),
      axles: [axle(1.67), axle(3), axle(4.33)],
      track: 2,
      wheelRadius: 0.4,
      wheelWidth: 0.24,
      mountHeight: -0.33,
      springSpacing: 0.65,
      carrier: {
        // The gooseneck too, up its fixed ramps.
        deck: [0, 2],
        capacity: 40000,
        ramps: { kind: 'flip', hinge: { y: 0, z: 6.75 }, length: 2.6, lanes: [-0.85, 0.85], width: 0.9, thickness: 0.08, maxAngle: 0.7 },
        // Short and steep (about 33°), within the deck's width.
        steps: { low: { y: 0, z: -1.35 }, high: { y: 0.64, z: -2.35 }, lanes: [-0.8, 0.8], width: 0.9, thickness: 0.02 },
      },
      // Between the step ramps, at the foot of the neck: pulls vehicles up the deck from behind.
      winches: [{ label: 'deck', mount: { x: 0, y: 0.12, z: -2.25 } }],
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 45,
      compression: 2.7,
      relaxation: 3.7,
      restLength: 0.3,
      maxTravel: 0.12,
      antiRoll: 30,
      rollCenter: 1.3,
      rollAssist: 60,
      brake: 1100,
      handbrake: 2400,
      coastBrake: 3,
    },
  },
  // 13.6 m flatbed semitrailer on a high fifth wheel, three axles under its rear, a headboard at the front: the deck
  // about 1.6 m up, the frame 1 m off the ground (rough tracks). Ramps slid out from under the deck's tail.
  flatbed: {
    spec: trailer({
      name: 'Flatbed carrier',
      look: 'flatbed',
      // On the rear underrun bar.
      tailLamps: { x: 1, y: -0.5 },
      // Kingpin plate under the deck's front; the origin sits on the deck's top.
      coupler: { kind: 'fifthHigh', mount: { x: 0, y: -0.18, z: -5.6 } },
      mass: 7500,
      centerOfMass: { x: 0, y: -0.3, z: 0.5 },
      body: [
        // Deck: what the vehicles drive on, nose to tail (the tractor's wheels sweep under it, never reaching it).
        { halfExtents: { x: 1.275, y: 0.08, z: 6.8 }, center: { x: 0, y: -0.08, z: 0 } },
        // Frame under the deck, behind the tractor.
        { halfExtents: { x: 0.5, y: 0.22, z: 5.05 }, center: { x: 0, y: -0.38, z: 1.65 } },
        // Headboard.
        { halfExtents: { x: 1.275, y: 0.55, z: 0.05 }, center: { x: 0, y: 0.55, z: -6.75 } },
      ],
      stands: [-0.95, 0.95].map((x) => ({ halfExtents: { x: 0.1, y: 0.05, z: 0.14 }, center: { x, y: -1.55, z: -3.3 } })),
      axles: [axle(2.29), axle(3.6), axle(4.91)],
      track: 2,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      mountHeight: -0.73,
      springSpacing: 0.65,
      carrier: {
        deck: [0],
        capacity: 25000,
        ramps: { kind: 'slide', hinge: { y: 0, z: 6.8 }, length: 5, lanes: [-0.85, 0.85], width: 0.9, thickness: 0.1, maxAngle: 0.6 },
      },
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 45,
      compression: 2.7,
      relaxation: 3.7,
      restLength: 0.4,
      maxTravel: 0.15,
      antiRoll: 30,
      // High: the load rides on a high deck.
      rollCenter: 1.9,
      rollAssist: 60,
      brake: 900,
      handbrake: 2000,
      coastBrake: 3,
    },
  },
  // 7.45 m fifth-wheel caravan on a full-size pick-up's gooseneck ball, tandem axles 4.6 m behind the ball,
  // 2 m of rear overhang. Its upper deck rides low over the 8 ft bed, 0.25 m above the bed rails and below
  // the cab's roof, reaching 0.45 m ahead of the ball: its front corners swing round 9 cm short of the cab's
  // back, so the pick-up turns under it at any angle, its tail clear of the living box's front. Origin about
  // 1.07 m up, level with the bed floor; the coupler 7 cm above it, on the ball's center.
  caravan: {
    spec: trailer({
      name: 'Fifth-wheel caravan',
      look: 'caravan',
      // Low on the rear wall.
      tailLamps: { x: 1, y: -0.05 },
      // Under the living box's floor, from its front: none under the upper deck, out over the pick-up.
      frame: { bottom: -0.37, top: -0.25, front: -0.45 },
      coupler: { kind: 'gooseneck', mount: { x: 0, y: 0.07, z: -2.3 } },
      mass: 3000,
      // About 18 % of the weight on the ball, as these caravans are built for.
      centerOfMass: { x: 0, y: 0.5, z: 1.49 },
      body: [
        // Upper deck over the pick-up's bed, the bedroom.
        { halfExtents: { x: 1.25, y: 0.825, z: 1.1 }, center: { x: 0, y: 1.475, z: -1.65 } },
        // Living box, just above the wheels.
        { halfExtents: { x: 1.25, y: 1.275, z: 2.625 }, center: { x: 0, y: 1.025, z: 2.075 } },
      ],
      // Landing legs at the living box's front corners, wider than the pick-up's tail.
      stands: [-1, 1].map((x) => ({ halfExtents: { x: 0.07, y: 0.05, z: 0.07 }, center: { x, y: -1.02, z: -0.4 } })),
      // Fitted out to live in: the goods go in the lounge's lockers.
      interior: CARAVAN_FITOUT,
      cargo: CARAVAN_LOCKERS,
      axles: [axle(1.9), axle(2.75)],
      track: 2,
      wheelRadius: 0.37,
      wheelWidth: 0.215,
      mountHeight: -0.45,
      springSpacing: 0.6,
    }),
    tuning: {
      ...TRAILER_DRIVE,
      stiffness: 40,
      compression: 2.4,
      relaxation: 3.4,
      restLength: 0.3,
      maxTravel: 0.15,
      antiRoll: 25,
      rollCenter: 0.6,
      brake: 300,
      handbrake: 700,
      coastBrake: 1,
    },
  },
}

export const TRAILER_IDS = Object.keys(TRAILERS) as TrailerId[]
