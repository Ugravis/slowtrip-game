import type { Vec3 } from '@/game/core/math'
import { PICKUP_HULLS } from './models/pickupHulls'
import type { VehicleParts } from './parts'
import { FULL_DRIVELINE, type DrivelineSpec } from './drivetrain'
import type { FuelSpec } from './fuel'
import type { GearboxSpec } from './gearbox'
import type { HydrostaticSpec } from './hydrostatic'
import type { MechanicalTrackSpec } from './trackDrive'
import type { TowPointSpec, WinchSpec } from '@/game/winch'
import type { CargoBaySpec } from '@/game/cargo'
import { CAMPER_FITOUT, CAMPER_GARAGE } from '@/game/interior/camperFitout'
import type { InteriorSpec } from '@/game/interior/interiorSpec'
import type { HitchSpec } from '@/game/trailer/hitch'
import type { CockpitSpec } from './cockpit'
import type { HudAnchor } from './hud'
import type { TipperSpec } from '@/game/mechanism'
import type { FuelFlapSpec, VehicleDoorSpec } from './doors'

/**
 * Chassis space: origin at the frame center, +Y up, forward is -Z, +X is the right side.
 * A spec is the fixed geometry of a vehicle: changing it means rebuilding the simulation.
 */
interface VehicleSpecBase {
  name: string
  /** Sprung mass in kg (frame, body, engine). */
  mass: number
  /** Center of mass in chassis space. Kept low for rollover stability. */
  centerOfMass: Vec3
  /** Body boxes in chassis space: the chassis colliders, also drawn as the see-through body. */
  body: BodyVolume[]
  /**
   * Driver's seat, pedals and steering wheel, rendering and first-person view only: the eyes sit in
   * the seated mannequin's head (see `cockpitEye`). Every vehicle has one (`VehicleDefinition`); trailers none.
   */
  cockpit?: CockpitSpec
  /** Head-up display on the drawn dashboard (see `HudAnchor`); omitted, it stands on the steering wheel's top. */
  hud?: HudAnchor
  /** Distance between the front axle and the rear axle (or rear bogie center), in meters. */
  wheelBase: number
  /** Axles from front to back: position along the chassis and role. */
  axles: AxleLayout[]
  /**
   * Turning-center line (chassis Z) with rear steering engaged; omitted, the
   * vehicle has none. Axles behind it flagged `rearSteer` counter-steer.
   */
  rearSteerCenter?: number
  /** Distance between left and right wheel centers, in meters. */
  track: number
  wheelRadius: number
  wheelWidth: number
  /** Lateral distance of each coil-over from the center line, in meters. */
  springSpacing: number
  /** Engine and automatic gearbox; `lowRange` says whether a transfer case offers a low range. */
  gearbox: GearboxSpec
  /** Whether the driver's all-wheel drive and diff lock exist on this vehicle. */
  driveline: DrivelineSpec
  /**
   * Road car: a unibody, engine and gearbox in one block at the driven axle, no transfer case.
   * `transverse`: across, over the front axle; `mid`: lengthwise, ahead of the rear axle.
   * Absent: ladder frame, engine up front and a transfer case. Rendering only.
   */
  roadLayout?: 'transverse' | 'mid'
  /**
   * Engine and its compartment, rendering only (see `buildDrivelineLayout`). The engine stands level,
   * as low as the axles under it allow: its sump clears their top by at least 5 cm at rest.
   */
  engine: EngineSpec
  /**
   * Ladder frame rails, rendering only: bottom and top in chassis space, above the axles' bump
   * clearance. Absent: `DEFAULT_FRAME`. Road cars (`roadLayout`): the unibody's floor rails, low along
   * the sills and cut around each axle (see `buildFrameLayout`). `front`, `rear`: the rails' ends in z,
   * else 10 cm inside the body's.
   */
  frame?: { bottom: number; top: number; front?: number; rear?: number }
  /** Headlight height in chassis space; defaults to the 4x4's. */
  lampY?: number
  /**
   * Tail lamps on a bar across the frame end (trucks with no rear body): their spread from the center
   * line and height, chassis space. Absent: in the body's rear face, at the headlights' height.
   */
  tailLamps?: { x: number; y: number }
  /**
   * Head and tail lamps set at these points of the body or frame instead (the left one mirrored: `x` is
   * their spread from the center line), as tracked vehicles carry them on their hulls, decks or fenders.
   */
  lamps?: {
    head: Vec3
    tail: Vec3
    /** Rectangular head lenses this size (x across, y high, z deep) instead of round ones. */
    headSize?: Vec3
  }
  /**
   * Rotating beacons (work vehicles), chassis space: the base of each, on the cab roof. Rendering only;
   * on a slewing house when above its ring. Lit with the engine, switched from the quick menu.
   */
  beacons?: Vec3[]
  /**
   * Upright tail lamps in the body's rear face, either side of rear doors: their spread from the
   * center line, center height and height, chassis space. In place of the usual ones.
   */
  tailLampPillars?: { x: number; y: number; height: number; width?: number }
  /** Tank, filler and consumption figures. */
  fuel: FuelSpec
  /** Damage points taken before the engine breaks: `DEFAULT_CAPACITY` when absent, more for vehicles built to take hits (see `VehicleDamage`). */
  damageCapacity?: number
  /**
   * Winches, the default one (picked first) first; none on road cars. Each is rated from the
   * vehicle's weight (see `Winch`).
   */
  winches?: WinchSpec[]
  /** Load bay, if the vehicle has room to haul goods: the race car has none. */
  cargo?: CargoBaySpec
  /** A dump bed tipped back in work mode (A, then Z / S), its load bay in it; with a gate swinging from its top, if any. */
  tipper?: TipperSpec
  /** A room the walker can step into through its doors (a camper fit-out), if any. */
  interior?: InteriorSpec
  /** Body doors the walker swings by hand, looks only (see `VehicleDoorSpec`): none until the body has a drawn model. */
  doors?: VehicleDoorSpec[]
  /** The drawn model's fuel filler flap (`flap_fuel`), opened by the game while the tank fills (see `FuelFlap`). */
  fuelFlap?: FuelFlapSpec
  /** Shared kit parts the drawn vehicle uses instead of the game's own (see `VehicleParts`). */
  parts?: VehicleParts
  /**
   * Tow points, front, rear and on both sides: where another vehicle's winch cable hooks (never
   * this vehicle's own). Recovery points on off-roaders, on the ladder frame (its ends, under the
   * rails on the sides: rail bottom at chassis y -0.12); screw-in tow eyes in road cars' bumpers and
   * sills. The front one sits on the center line, under the winch where there is one.
   */
  towPoints: TowPointSpec[]
  /** Trailer hitch at the rear, if any (see `HitchKind`). */
  hitch?: HitchSpec
  /** Gooseneck ball in a pick-up's bed, if any: kept alongside the rear hitch, in place of the bed's room for goods. */
  gooseneck?: HitchSpec
  /**
   * Spring rate of each axle relative to the tuning's, when the wheels carry only part of the weight
   * (a trailer's coupler takes the rest). Absent: rated from the weight spread (see `axleSpringScales`).
   */
  springScales?: number[]
}

export interface EngineSpec {
  /**
   * Engine bounding box (x across, y up, z along), chassis space, with its manifolds, ancillaries and
   * sump; the crankshaft sits at `CRANK_HEIGHT` of its height. Lengthwise on a ladder frame, the sump
   * is stepped: shallow over the front axle (`SUMP_FRONT`, `SUMP_STEP`), deep behind it.
   */
  center: Vec3
  size: Vec3
  /** Engine compartment: under the hood, or under the cab and up into its tunnel on a cab-over truck. */
  bay: { center: Vec3; size: Vec3 }
  /** Transfer case drop, input to output, in meters: all-wheel drive only. */
  transferDrop?: number
}

/** Independent suspension: one Rapier ray per wheel, each with its own spring. */
export interface IndependentSpec extends VehicleSpecBase {
  kind: 'independent'
  /**
   * Height of the coil-over top mounts in chassis space. The wheel carrier slides straight
   * down from there (parallel arms, motion ratio 1): spring length = hub drop below the mount.
   */
  mountHeight: number
  /** Articulated steering (a wheel loader's): the front axle on a front frame hinged to the rear one, if any. */
  articulation?: ArticulationSpec
}

/**
 * Articulated steering: a front frame carrying the front axle, hinged to the rear frame (cab, engine, rear axle) on a
 * vertical pin at `pivotZ` (chassis z, on the center line). The frames fold up to the tuning's `maxSteer` either way,
 * the hinge's angle following the steering command at its rate: the front wheels point along the front frame,
 * never steered on it. Everything ahead of the pin (body volumes by their center, axles) swings with the front frame.
 * The front axle is bolted to its frame, no springs: only its tires give, at `frontTire`'s rate and damping (per kg of
 * the body, as the tuning's) and over `squash` m, and it leaves the ground rather than droop. The rear axle is a rigid beam on coil springs
 * (the tuning's), `springSpacing` apart (see `ArticulatedVehicle`). `front`: the front frame's share of `mass` (frame, axle, wheels) and its center with the
 * frames in line, chassis space: the vehicle's center of mass follows it as it swings. `ram`: the left steering ram (the right one mirrored), drawn only: `base` its barrel's
 * pin on the rear frame, `rod` its rod's pin on the front frame with the frames in line, chassis space.
 */
export interface ArticulationSpec {
  pivotZ: number
  frontTire: { stiffness: number; damping: number; squash: number }
  front: { mass: number; center: Vec3 }
  ram: { base: Vec3; rod: Vec3; radius: number }
}

/** Solid axles: each axle is a rigid body hinged to the chassis, carrying both wheels. */
export interface SolidAxleSpec extends VehicleSpecBase {
  kind: 'solidAxle'
  /** Mass of one axle with its wheels, in kg (unsprung mass). */
  axleMass: number
  /** Spring top mount height in chassis space. */
  springTopY: number
  /** Spring seat height above the axle center, in axle space. */
  seatY: number
  /** Axle housing collider (half extents, centered on the axle) and differential ball radius. */
  housingHalfExtents: Vec3
  diffRadius: number
  /**
   * Tire vertical stiffness (N/m) and damping (N·s/m). The damping stays light (ratio ≈ 0.1 on the
   * axle): it pushes hardest the instant a tire meets a rock, which throws the light axle up.
   */
  tireStiffness: number
  tireDamping: number
}

/** A belt run around the sprocket or the idler: wheel center (chassis y, z) and radius, in meters. */
export interface TrackWheel {
  y: number
  z: number
  radius: number
}

/** How a tracked vehicle's road wheels are sprung (see `TrackedVehicle`). */
export type TrackSuspension =
  /** A coil-over per road wheel, its hub sliding straight up and down. */
  | { kind: 'coil' }
  /**
   * A torsion bar per road wheel, across the hull, twisted by a trailing arm `armLength` long whose hub
   * hangs `armAngle` (rad) below the arm's pivot at rest. The hub strokes along the arc, up and back: a
   * blow from ahead compresses the spring instead of only shoving the hull. Dampers only on the
   * `damped` axles (indices), as on tanks: the first and last stations.
   */
  | { kind: 'torsion'; armLength: number; armAngle: number; damped: number[] }
  /**
   * No springs: each side's road wheels on one rigid track frame, hinged at `pivotZ` (chassis z, at the
   * sprocket) and resting ahead on an equalizer bar across the hull. As one frame's nose rises the
   * other's drops, up to `maxAngle` (rad) each: the tracks follow a twisted ground like a crawler
   * dozer's. The tuning's spring is then the pads' and the frame's stiffness.
   */
  | { kind: 'rigid'; pivotZ: number; maxAngle: number }

/**
 * Road wheels paired front to back on balance beams (axles 0 and 1, 2 and 3...), each beam's spring at
 * its pivot, halfway: an obstacle under one wheel lifts it and presses the other down, both carrying
 * the same load. `swing`: how far a wheel may rise above the pivot (the beam's stops), in meters.
 */
export type TrackTransmission = ({ kind: 'hydrostatic' } & HydrostaticSpec) | ({ kind: 'mechanical' } & MechanicalTrackSpec)

export interface BogieSpec {
  swing: number
}

/**
 * Tracks: under each side, road wheels on trailing arms (one `axles` entry per left/right pair, none
 * steered), the belt wrapped around them, the sprocket and the idler. Each road wheel is a contact
 * with its own spring, swept like an independent wheel (`wheelRadius`: the road wheels', `wheelWidth`:
 * the belt's, `track`: the gauge). The tracks skid to steer (see `TrackedVehicle`).
 */
export interface TrackedSpec extends VehicleSpecBase {
  kind: 'tracked'
  /** Road wheel spring mounts' height in chassis space (see `IndependentSpec.mountHeight`). */
  mountHeight: number
  /**
   * Hydrostatic drive (the engine's speeds are `gearbox`'s: one ratio, no converter), or a mechanical one
   * through `gearbox` and a steering differential.
   */
  transmission: TrackTransmission
  /**
   * Drive sprocket and idler, at either end: the sprocket at the rear (engine at the back, or a propshaft back
   * to it) or at the front (`sprocket.z` < `idler.z`). The belt runs round both alike (see `trackEnds`).
   */
  sprocket: TrackWheel
  idler: TrackWheel
  suspension: TrackSuspension
  /** Road wheels on bogies, else each on its own spring. Not with a `rigid` suspension. */
  bogies?: BogieSpec
  /**
   * Slewing ring between the car body and the house (or the hull and a turret), on the chassis' center line. Everything over its
   * mid-plane `y` turns with the house (see `Slew`): body volumes by their center, cab, engine, lamps, tow points.
   * `rate`: top swing speed, rad/s; `accel`: how fast the swing motor gets there, rad/s²; `brake`: how fast the
   * swing brake stops it once let go, rad/s² (stronger: the house stops close to where it was let go).
   * `z`: the axis' place along the chassis, 0 when absent. `control`: `work` (default), a work mode (A) where
   * Q / D swing the house and the tracks hold; `camera`, the house (a turret) follows the camera while driving
   * and A locks it.
   */
  swingRing?: { y: number; radius: number; height: number; rate: number; accel: number; brake: number; z?: number; control?: 'work' | 'camera' }
}

export type VehicleSpec = IndependentSpec | SolidAxleSpec | TrackedSpec

export interface AxleLayout {
  /** Axle position along the chassis (chassis Z, forward is -Z). */
  z: number
  /**
   * Steered by the wheel when > 0, 0 fixed. The angle itself follows the
   * Ackermann geometry (see `Steering`): a second steered axle turns less.
   */
  steer: number
  /** Driven in 2WD; with all-wheel drive engaged every axle is. */
  driven: boolean
  /** Counter-steers when the driver engages rear steering (needs the spec's `rearSteerCenter`). */
  rearSteer?: boolean
}

export interface BodyVolume {
  /** The box, or with a `hull` the hull's bounding box (bounds, inertia, blueprints). */
  halfExtents: Vec3
  center: Vec3
  /** Convex hull points, chassis space: the collider (and the dev body) instead of the box. Few points. */
  hull?: readonly Vec3[]
  /** Swings with this body door (see `VehicleDoorSpec`), about its hinge: a tailgate. */
  door?: string
}

/** A collision hull as exported from Blender (`tools/blender/slowtrip_hulls.py`). */
export interface BodyHull {
  name: string
  door?: string
  points: readonly Vec3[]
}

/** A body volume from a collision hull: the hull, boxed by its bounds. */
export const hullVolume = ({ points: hull, door }: BodyHull): BodyVolume => {
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const p of hull)
    for (const k of ['x', 'y', 'z'] as const) {
      min[k] = Math.min(min[k], p[k])
      max[k] = Math.max(max[k], p[k])
    }
  return {
    halfExtents: { x: (max.x - min.x) / 2, y: (max.y - min.y) / 2, z: (max.z - min.z) / 2 },
    center: { x: (max.x + min.x) / 2, y: (max.y + min.y) / 2, z: (max.z + min.z) / 2 },
    hull,
    ...(door ? { door } : {}),
  }
}

export interface WheelSpec {
  /**
   * Independent: suspension mount in chassis space.
   * Solid axle: hub center in axle space (z = 0).
   */
  mount: Vec3
  front: boolean
  /** -1 left, 1 right. */
  side: -1 | 1
  /** Share of the steering angle, 0 = not steered. */
  steer: number
  /** Driven in 2WD (see `AxleLayout.driven`). */
  driven: boolean
  /** Axle index, from 0 at the front. */
  axle: number
}

/** Live-tunable parameters, applied without rebuilding the vehicle. */
export interface VehicleTuning {
  /**
   * Spring stiffness per unit of chassis mass (1/s²), on average: each axle's springs are rated for its
   * static load (see `axleSpringScales`), so every wheel sags ≈ 9.81 / (wheel count · stiffness).
   */
  stiffness: number
  /** Damping while compressing / extending, per unit of chassis mass (1/s). Ratio ≈ damping / √stiffness. */
  compression: number
  relaxation: number
  /** Spring length at rest, in meters. */
  restLength: number
  /** Allowed travel around the rest length, in meters. */
  maxTravel: number
  /**
   * Anti-roll bar stiffness per unit of chassis mass (N·m/rad per kg).
   * 0 disconnects it: full articulation, more body roll.
   */
  antiRoll: number
  /**
   * Roll center height above the ground, in meters: where lateral tire forces reach the body.
   * Lower = more body roll in turns (0 = forces at the contact patch, full roll).
   */
  rollCenter: number
  /** Tire grip coefficient (max friction relative to the load). */
  frictionSlip: number
  /** Lateral grip multiplier. */
  sideFriction: number
  /**
   * Engine force per wheel in 1st gear at peak torque with every wheel driven, in newtons: the total
   * is this × wheel count. The torque converter multiplies it at low speed (`GearboxSpec.converterRatio`).
   */
  engineForce: number
  /** Top-gear speed at the governed engine speed, in m/s. */
  maxSpeed: number
  /** Reverse gear force relative to 1st gear. */
  reverseRatio: number
  /** Reverse gear speed at the governed engine speed (high range), in m/s. */
  reverseSpeed: number
  /** Low range reduction: force × ratio, top speed ÷ ratio. */
  lowRangeRatio: number
  /** Brake impulse caps per wheel and per physics step. */
  brake: number
  handbrake: number
  /** Light drag applied when coasting (engine braking). */
  coastBrake: number
  /** Max lead-axle angle at standstill, in radians (centerline: the inner wheel turns a little more). */
  maxSteer: number
  /** Max angle multiplier, reached at `steerFadeSpeed`. */
  highSpeedSteer: number
  /** Speed at which the steering angle has faded to `highSpeedSteer`, in m/s. */
  steerFadeSpeed: number
  /** Steering speed, in radians per second. */
  steerRate: number
  /**
   * Arcade roll assist past a few degrees of roll, in 1/s² per radian (see `assistRoll`): road tractors
   * and their semitrailers, which a loaded turn would otherwise tip over. Absent: none.
   */
  rollAssist?: number
}

export type VehicleId =
  | 'gt3'
  | 'sedan'
  | 'independent'
  | 'van'
  | 'van4x4'
  | 'solidAxle'
  | 'pickup'
  | 'truck'
  | 'tractor'
  | 'heavyTractor'
  | 'rigidTruck'
  | 'military'
  | 'carrier'
  | 'bogieCarrier'
  | 'fastTracked'
  | 'fastBogie'
  | 'crawler'
  | 'excavator'
  | 'loader'

/**
 * The solid-axle 4x4: a full-size crew-cab pick-up with an 8 ft bed, after a Ford F-250: 6.6 m long,
 * 4.47 m wheelbase, the cab's back 1.52 m ahead of the rear axle. Long enough for a gooseneck ball over
 * the axle with room for a caravan's nose to swing round behind the cab.
 */
/** Cab doors swing 65° out. */
const CAB_DOOR_OPEN = (65 * Math.PI) / 180

/**
 * The full-size pick-up's doors: four cab doors hung at their front edge (A and B pillars) on the lower
 * body's flank, handles at the belt line; the tailgate hinged at the bed floor, down flat.
 */
const F250_DOORS: VehicleDoorSpec[] = [
  { id: 'frontLeft', hinge: { x: -0.95, y: 0, z: -1.6 }, axis: { x: 0, y: -1, z: 0 }, openAngle: CAB_DOOR_OPEN, handle: { x: -0.95, y: 0.6, z: -0.66 } },
  { id: 'frontRight', hinge: { x: 0.95, y: 0, z: -1.6 }, axis: { x: 0, y: 1, z: 0 }, openAngle: CAB_DOOR_OPEN, handle: { x: 0.95, y: 0.6, z: -0.66 } },
  { id: 'rearLeft', hinge: { x: -0.95, y: 0, z: -0.45 }, axis: { x: 0, y: -1, z: 0 }, openAngle: CAB_DOOR_OPEN, handle: { x: -0.95, y: 0.6, z: 0.5 } },
  { id: 'rearRight', hinge: { x: 0.95, y: 0, z: -0.45 }, axis: { x: 0, y: 1, z: 0 }, openAngle: CAB_DOOR_OPEN, handle: { x: 0.95, y: 0.6, z: 0.5 } },
  { id: 'tailgate', hinge: { x: 0, y: 0.3, z: 3.415 }, axis: { x: 1, y: 0, z: 0 }, openAngle: Math.PI / 2, handle: { x: 0, y: 0.62, z: 3.415 } },
]

/**
 * What the drawn full-size pick-up (`pickup`) adds to the test one: its doors, and its lamps as the model has
 * them (rectangular head lamps beside the grille, tall tail lamps on the bed's rear corners). Lenses a hair
 * larger than the model's, and proud of them: no shared face to flicker.
 */
const PICKUP_LOOKS = {
  doors: F250_DOORS,
  lamps: { head: { x: 0.695, y: 0.5625, z: -3.194 }, headSize: { x: 0.334, y: 0.129, z: 0.014 }, tail: { x: 0.883, y: 0.53, z: 3.4225 } },
  tailLampPillars: { x: 0.883, y: 0.53, height: 0.345, width: 0.166 },
  // Hinged on its front edge, the free edge swinging out and back (the flap is on the left flank).
  fuelFlap: { axis: { x: 0, y: -1, z: 0 }, openAngle: 1.9 },
  // On the instrument hood's top (y 0.86, z -1.36 to -1.5 on the model), behind the steering wheel.
  hud: { y: 0.86, z: -1.45 },
  parts: {
    steeringWheel: 'modern3',
    seat: 'bucket',
    engine: 'v8',
    // Front passenger beside the driver; the rear bench across the crew cab, its reclined back clear of the cab's
    // rear wall (z 0.715): the back's top reaches 0.16 m behind its center.
    passengers: [
      { seat: 'bucket', hip: { x: 0.42, y: 0.38, z: -0.91 } },
      { seat: 'bench', hip: { x: 0, y: 0.38, z: 0.27 }, width: 1.5 },
    ],
  } satisfies VehicleParts,
}

const F250_BODY = {
  // Recovery points on the frame ends (about 0.7 m up; the rear one on the bumper, above the hitch),
  // side ones on the rock sliders between the axles.
  towPoints: [
    { label: 'front', mount: { x: 0, y: -0.12, z: -3.45 } },
    { label: 'rear', mount: { x: 0, y: -0.05, z: 3.575 } },
    { label: 'left', mount: { x: -1.03, y: -0.1, z: 0 } },
    { label: 'right', mount: { x: 1.03, y: -0.1, z: 0 } },
  ] satisfies TowPointSpec[],
  centerOfMass: { x: 0, y: 0.05, z: 0 },
  // 7.3 L petrol V8, lengthwise behind the front axle (front-mid), up to the firewall, under the hood;
  // the front differential under the sump's shallow end.
  engine: {
    center: { x: 0, y: 0.08, z: -2.15 },
    size: { x: 0.75, y: 0.7, z: 0.9 },
    // Down to the skid plate, just under the sump.
    bay: { center: { x: 0, y: 0.195, z: -2.43 }, size: { x: 1.6, y: 1.01, z: 1.49 } },
    transferDrop: 0.31,
  },
  frame: { bottom: -0.12, top: 0 },
  // The drawn pick-up's hulls (front with its bumper, crew cab; the bed's floor, walls and tailgate, hollow to
  // walk in): the test one's body too.
  body: PICKUP_HULLS.map(hullVolume),
  // Front row; floor on the frame, heels at the firewall; an SUV seat, the wheel well up between the knees.
  cockpit: {
    hip: { x: -0.42, y: 0.38, z: -0.91 },
    recline: 0.38,
    heel: { y: 0.05, z: -1.56 },
    wheel: { center: { x: -0.42, y: 0.75, z: -1.19 }, radius: 0.19, tilt: 0.45, ratio: 17 },
  },
  // 8 ft bed behind the cab: from the bed floor, inside the lower body's sides, up past their top.
  cargo: { center: { x: 0, y: 0.7, z: 2.065 }, halfExtents: { x: 0.8, y: 0.4, z: 1.22 }, maxMass: 1200, maxVolume: 2.4 },
  wheelBase: 4.47,
  // Rear-wheel drive; the front axle joins with all-wheel drive.
  axles: [
    { z: -2.235, steer: 1, driven: false },
    { z: 2.235, steer: 0, driven: true },
  ],
  track: 1.75,
  wheelRadius: 0.46,
  wheelWidth: 0.34,
  driveline: FULL_DRIVELINE,
}

/**
 * The full-size pick-up: a 140 L steel tank hung outside the left frame rail, from the cab's back to
 * the rear wheel; the filler sits on the left flank above it. The 7.3 L petrol V8 drinks about 1.6
 * times the mid-size pick-up's V6: twice its idle, near twice its full-power flow.
 */
const F250_FUEL: FuelSpec = {
  capacity: 140,
  idleFlow: 2,
  fullFlow: 80,
  fillRate: 40,
  tanks: [{ shape: 'box', center: { x: -0.69, y: -0.19, z: 1.225 }, size: { x: 0.42, y: 0.38, z: 0.9 } }],
  filler: { x: -0.95, y: 0.5, z: 1.25 },
}

/** The full-size pick-up: electric winch behind the front bumper. */
// Fairlead in front of the drawn bumper (its face at z -3.42), the drum hidden inside it.
const F250_WINCH: WinchSpec = { label: 'front', mount: { x: 0, y: 0.15, z: -3.47 } }

/**
 * The independent 4x4: a European mid-size double-cab pick-up, after a Ford Ranger: 5.37 m long, 1.87 m
 * wide, 1.86 m high, 3.27 m wheelbase, a 1.55 m bed behind a four-door cab. The frame's top rides
 * 0.65 m up (0.85 m on the full-size one).
 */
const RANGER_BODY = {
  // Recovery points on the frame ends (about 0.7 m up; the rear one on the bumper, above the hitch),
  // side ones on the rock sliders between the axles.
  towPoints: [
    { label: 'front', mount: { x: 0, y: -0.02, z: -2.505 } },
    { label: 'rear', mount: { x: 0, y: 0.08, z: 2.805 } },
    { label: 'left', mount: { x: -0.95, y: -0.03, z: 0 } },
    { label: 'right', mount: { x: 0.95, y: -0.03, z: 0 } },
  ] satisfies TowPointSpec[],
  // 3.0 L V6, lengthwise behind the front axle (front-mid), up to the firewall, under the hood; the
  // front differential under the sump's shallow end.
  engine: {
    center: { x: 0, y: 0.13, z: -1.385 },
    size: { x: 0.6, y: 0.7, z: 0.75 },
    // Down to the skid plate, just under the sump; up to the hood.
    bay: { center: { x: 0, y: 0.18, z: -1.72 }, size: { x: 1.45, y: 0.98, z: 1.6 } },
    transferDrop: 0.31,
  },
  frame: { bottom: -0.12, top: 0 },
  body: [
    // Lower body: hood, doors and bed sides, their top 1.32 m up.
    { halfExtents: { x: 0.935, y: 0.335, z: 2.685 }, center: { x: 0, y: 0.335, z: 0.15 } },
    // Double cab, two rows of seats, its roof 1.86 m up.
    { halfExtents: { x: 0.87, y: 0.27, z: 1.025 }, center: { x: 0, y: 0.94, z: 0.105 } },
  ],
  // Front row, about 0.95 m up; floor on the frame, heels at the firewall, the wheel well up between the knees.
  cockpit: {
    hip: { x: -0.4, y: 0.3, z: -0.145 },
    recline: 0.38,
    heel: { y: 0.02, z: -0.795 },
    wheel: { center: { x: -0.4, y: 0.65, z: -0.425 }, radius: 0.19, tilt: 0.45, ratio: 17 },
  },
  // Bed behind the cab: from the bed floor (0.84 m up), inside the lower body's sides, up past their top.
  cargo: { center: { x: 0, y: 0.6, z: 1.99 }, halfExtents: { x: 0.78, y: 0.41, z: 0.77 }, maxMass: 1000, maxVolume: 1.6 },
  wheelBase: 3.27,
  // Rear-wheel drive; the front axle joins with all-wheel drive.
  axles: [
    { z: -1.635, steer: 1, driven: false },
    { z: 1.635, steer: 0, driven: true },
  ],
  // 265/60 R18 tires.
  track: 1.62,
  wheelRadius: 0.39,
  wheelWidth: 0.265,
  driveline: FULL_DRIVELINE,
}

/** The mid-size pick-up: an 80 L tank ahead of the rear wheels, under the cab's back; the filler on the bed's flank. V6. */
const RANGER_FUEL: FuelSpec = {
  capacity: 80,
  idleFlow: 1,
  fullFlow: 45,
  fillRate: 40,
  tanks: [{ shape: 'box', center: { x: -0.62, y: -0.15, z: 0.55 }, size: { x: 0.38, y: 0.3, z: 0.75 } }],
  filler: { x: -0.93, y: 0.45, z: 1.25 },
}

/** The mid-size pick-up: electric winch behind the front bumper. */
const RANGER_WINCH: WinchSpec = { label: 'front', mount: { x: 0, y: 0.2, z: -2.585 } }

const SHARED_DRIVE = {
  frictionSlip: 1.3,
  sideFriction: 1,
  // 6400 N in all: 3200 per rear wheel in 2WD.
  engineForce: 1600,
  maxSpeed: 44,
  reverseRatio: 0.6,
  reverseSpeed: 8.3,
  lowRangeRatio: 2.6,
  brake: 60,
  handbrake: 140,
  coastBrake: 4,
  maxSteer: 0.6,
  highSpeedSteer: 0.35,
  steerFadeSpeed: 22,
  steerRate: 1.8,
}

/** The full-size pick-up weighs about 45 % more than `SHARED_DRIVE` is rated for: as much more force and braking. */
const F250_DRIVE = {
  // 9200 N in all: 4600 per rear wheel in 2WD.
  engineForce: 2300,
  brake: 85,
  handbrake: 200,
}

/** The mid-size pick-up weighs about 20 % more than `SHARED_DRIVE` is rated for. */
const RANGER_DRIVE = {
  // 7800 N in all: 3900 per rear wheel in 2WD.
  engineForce: 1950,
  brake: 72,
  handbrake: 170,
}

/** What a vehicle is for, shown on the blueprint page: road car, off-roader, van or truck. */
export type VehicleCategory = 'car' | 'offroad' | 'van' | 'truck'

/** What a work or service vehicle is for: a building site's machines, the army's. */
export type VehicleUse = 'work' | 'military'

/**
 * dev: a test vehicle, drawn from its spec (see-through body: its colliders, the mechanics shown). prod: a
 * drawn instance of a dev vehicle (its base), same simulation, with a body model and its own looks.
 */
export type VehicleTier = 'dev' | 'prod'

export interface VehicleDefinition {
  category: VehicleCategory
  use?: VehicleUse
  /** dev when absent. */
  tier?: VehicleTier
  /** A prod vehicle's test vehicle: the dev entry it is drawn from. */
  base?: VehicleId
  spec: VehicleSpec & { cockpit: CockpitSpec }
  tuning: VehicleTuning
}

/** Road cars: one driven axle, open differentials, no transfer case. */
const ROAD_DRIVELINE: DrivelineSpec = { allWheelDrive: false, diffLock: false }

/** Both panel vans: a long high-roof van on a ladder frame. Screw-in tow eyes in the bumpers and sills. */
const VAN_BODY = {
  towPoints: [
    { label: 'front', mount: { x: 0, y: -0.35, z: -2.85 } },
    // On the rear bumper, above the hitch.
    { label: 'rear', mount: { x: 0, y: -0.15, z: 3.14 } },
    { label: 'left', mount: { x: -1.02, y: -0.45, z: 0 } },
    { label: 'right', mount: { x: 1.02, y: -0.45, z: 0 } },
  ] satisfies TowPointSpec[],
  // Diesel four-cylinder and a 9-speed automatic, its spread narrowed like the 4x4s' (1st puts down the engine force).
  gearbox: { ratios: [5.6, 4.1, 3.0, 2.3, 1.85, 1.5, 1.27, 1.12, 1], idleRpm: 750, peakRpm: 3200, maxRpm: 4200, lowRange: false, converterRatio: 2 },
  // About 0.4 m above the sills, nose-heavy: engine up front, empty load box.
  centerOfMass: { x: 0, y: 0.1, z: -0.3 },
  // Diesel four, lengthwise over the front axle under the short hood, its rear under the dash: the
  // gearbox runs under the cab floor.
  engine: {
    center: { x: 0, y: -0.145, z: -1.725 },
    size: { x: 0.6, y: 0.65, z: 0.7 },
    bay: { center: { x: 0, y: -0.075, z: -2.05 }, size: { x: 1.6, y: 0.95, z: 1.4 } },
    transferDrop: 0.36,
  },
  // Rails under the floor, a little above the wheel hubs.
  frame: { bottom: -0.32, top: -0.2 },
  body: [
    // Short hood, from the bumper to the windscreen's foot.
    { halfExtents: { x: 1.0, y: 0.46, z: 0.535 }, center: { x: 0, y: -0.06, z: -2.285 } },
    // Cab and high-roof load box in one, sills to roof: no face between them (the camper's room runs
    // through both).
    { halfExtents: { x: 1.0, y: 1.2, z: 2.43 }, center: { x: 0, y: 0.68, z: 0.68 } },
  ],
  // Upright seat (12°) high in the cab, floor 0.75 m up on the van: thighs level, shins near upright,
  // heels at the firewall; a flatter wheel.
  cockpit: {
    hip: { x: -0.5, y: 0.33, z: -0.75 },
    recline: 0.21,
    heel: { y: -0.1, z: -1.25 },
    wheel: { center: { x: -0.5, y: 0.74, z: -1.08 }, radius: 0.19, tilt: 0.75, ratio: 17 },
  },
  // Inside the load box, from its floor to the roof.
  cargo: { center: { x: 0, y: 0.91, z: 1.425 }, halfExtents: { x: 0.88, y: 0.95, z: 1.625 }, maxMass: 1300, maxVolume: 9.5 },
  wheelBase: 3.665,
  // Rear-wheel drive; on the 4x4 the front axle joins with all-wheel drive.
  axles: [
    { z: -1.8325, steer: 1, driven: false },
    { z: 1.8325, steer: 0, driven: true },
  ],
  track: 1.72,
  lampY: 0.25,
  // 80 L tank under the floor, ahead of the rear axle; filler on the left, behind the driver's door.
  fuel: {
    capacity: 80,
    idleFlow: 0.9,
    fullFlow: 40,
    fillRate: 40,
    tanks: [{ shape: 'box', center: { x: -0.45, y: -0.4, z: 0.6 }, size: { x: 0.6, y: 0.22, z: 0.7 } }],
    filler: { x: -1.0, y: 0.15, z: -0.2 },
  } satisfies FuelSpec,
}

const VAN_DRIVE = {
  ...SHARED_DRIVE,
  reverseRatio: 0.5,
  steerFadeSpeed: 40,
  maxSteer: 0.55,
  highSpeedSteer: 0.25,
  steerRate: 1.6,
}

/** The full-size pick-up on solid axles, as a test vehicle: see-through body, its colliders. */
const SOLID_AXLE_4X4: VehicleDefinition = {
  category: 'offroad',
  spec: {
    ...F250_BODY,
    fuel: F250_FUEL,
    kind: 'solidAxle',
    name: 'Solid axle 4x4',
    // The shared engine, raised: its sump clears the solid front axle's differential.
    engine: { ...F250_BODY.engine, center: { ...F250_BODY.engine.center, y: 0.125 }, transferDrop: 0.28 },
    // Ball on a pintle hook, both drawbar trailers, on a drop plate: the ball at the standard height (`BALL_HEIGHT`).
    hitch: { kind: 'combined', mount: { x: 0, y: -0.32, z: 3.565 } },
    // Gooseneck ball on the bed floor, 10 cm ahead of the rear axle: it shares the bed with the goods,
    // one or the other (see `usableHitches`).
    // The ball's center 7 cm over the floor (0.3): its plate sits on the floor, the ball stands clear of it.
    gooseneck: { kind: 'gooseneck', mount: { x: 0, y: 0.37, z: 2.135 } },
    winches: [F250_WINCH],
    mass: 2400,
    gearbox: { ratios: [5.8, 4.4, 3.4, 2.66, 2.08, 1.63, 1.28, 1], idleRpm: 800, peakRpm: 4200, maxRpm: 5500, lowRange: true, converterRatio: 2 },
    axleMass: 200,
    springSpacing: 0.62,
    springTopY: 0.1,
    seatY: 0.08,
    housingHalfExtents: { x: 0.575, y: 0.08, z: 0.08 },
    diffRadius: 0.17,
    // Load-range E tires for the full-size pick-up's weight: about the old 2 t 4x4's deflection.
    tireStiffness: 168000,
    tireDamping: 1480,
  },
  // Softer and longer travel: solid axles are about articulation.
  tuning: {
    ...SHARED_DRIVE,
    ...F250_DRIVE,
    stiffness: 18,
    // Damping ratio ≈ 0.5 / 0.7: the heavy axles need more than the independent setup.
    compression: 2.1,
    relaxation: 3,
    restLength: 0.5,
    maxTravel: 0.32,
    antiRoll: 0,
    // Panhard rod height: solid axles sit higher than independent ones.
    rollCenter: 0.5,
  },
}

export const VEHICLES: Record<VehicleId, VehicleDefinition> = {
  // Listed in spawn order, left to right (see `buildSpawnLayout`): lightest to heaviest.
  gt3: {
    category: 'car',
    spec: {
      kind: 'independent',
      name: 'GT3 race car',
      // Screw-in tow eyes, low in the bumpers.
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.45, z: -2.38 } },
        { label: 'rear', mount: { x: 0, y: -0.4, z: 2.28 } },
        { label: 'left', mount: { x: -1.05, y: -0.55, z: 0 } },
        { label: 'right', mount: { x: 1.05, y: -0.55, z: 0 } },
      ],
      mass: 1300,
      damageCapacity: 600,
      // Flat-six revving to 9000 rpm, close-ratio box. A racing clutch rather than a converter:
      // little multiplication at launch.
      gearbox: { ratios: [2.9, 2.2, 1.75, 1.45, 1.2, 1], idleRpm: 1200, peakRpm: 7000, maxRpm: 9000, lowRange: false, converterRatio: 1.5 },
      driveline: ROAD_DRIVELINE,
      // About 0.4 m above the ground, behind the middle: the engine sits ahead of the rear axle.
      centerOfMass: { x: 0, y: -0.35, z: 0.12 },
      body: [
        // Lower body, splitter to diffuser: 8 cm off the ground.
        { halfExtents: { x: 1.02, y: 0.335, z: 2.3 }, center: { x: 0, y: -0.33, z: -0.05 } },
        // Low cockpit, set back.
        { halfExtents: { x: 0.75, y: 0.25, z: 1.0 }, center: { x: 0, y: 0.255, z: 0.2 } },
        // Rear wing.
        { halfExtents: { x: 0.85, y: 0.04, z: 0.18 }, center: { x: 0, y: 0.47, z: 2.05 } },
      ],
      // Race seat 36 cm off the ground, lying back ahead of the engine; legs out to the pedals behind the
      // front axle, a small upright wheel close to the chest, quick steering.
      cockpit: {
        hip: { x: -0.38, y: -0.39, z: -0.3 },
        recline: 0.55,
        heel: { y: -0.62, z: -1.06 },
        wheel: { center: { x: -0.38, y: -0.06, z: -0.47 }, radius: 0.165, tilt: 0.25, ratio: 12 },
      },
      wheelBase: 2.6,
      // Rear-wheel drive.
      axles: [
        { z: -1.3, steer: 1, driven: false },
        { z: 1.3, steer: 0, driven: true },
      ],
      track: 1.7,
      wheelRadius: 0.345,
      // Slicks.
      wheelWidth: 0.31,
      mountHeight: 0,
      springSpacing: 0.55,
      lampY: -0.25,
      roadLayout: 'mid',
      // Floor rails along the sills, under the engine and the tank.
      frame: { bottom: -0.65, top: -0.55 },
      // Flat-six, wide and low, lengthwise between the cockpit and the rear axle; transaxle behind it.
      engine: {
        center: { x: 0, y: -0.3, z: 0.6 },
        size: { x: 0.85, y: 0.5, z: 0.65 },
        // Behind the seat, under the engine cover, back to the diffuser.
        bay: { center: { x: 0, y: -0.2, z: 1.05 }, size: { x: 1.3, y: 0.85, z: 1.8 } },
      },
      // 100 L safety cell ahead of the cockpit, away from the engine; quick-fill coupling under the hood lid.
      fuel: {
        capacity: 100,
        idleFlow: 1.6,
        fullFlow: 120,
        fillRate: 120,
        tanks: [{ shape: 'box', center: { x: 0, y: -0.38, z: -0.7 }, size: { x: 0.8, y: 0.35, z: 0.4 } }],
        filler: { x: 0.35, y: 0.02, z: -0.85 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // About 2.6 Hz with a 4 cm static sag; damping ratio ≈ 0.45 / 0.65.
      stiffness: 65,
      compression: 3.6,
      relaxation: 5.2,
      restLength: 0.44,
      maxTravel: 0.09,
      antiRoll: 60,
      rollCenter: 0.08,
      frictionSlip: 1.7,
      sideFriction: 1.1,
      // 9600 N in all, on the rear slicks: they spin at launch on full throttle.
      engineForce: 2400,
      maxSpeed: 77,
      reverseRatio: 0.25,
      reverseSpeed: 8.3,
      steerFadeSpeed: 77,
      brake: 75,
      handbrake: 130,
      coastBrake: 3.5,
      maxSteer: 0.45,
      highSpeedSteer: 0.12,
      steerRate: 2.2,
    },
  },
  sedan: {
    category: 'car',
    spec: {
      kind: 'independent',
      name: 'Compact sedan',
      // Detachable tow ball under the rear bumper, at the standard height (`BALL_HEIGHT`).
      hitch: { kind: 'ball', mount: { x: 0, y: -0.26, z: 2.45 } },
      // Screw-in tow eyes, low in the bumpers.
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.3, z: -2.25 } },
        // Under the tow ball.
        { label: 'rear', mount: { x: 0, y: -0.42, z: 2.3 } },
        { label: 'left', mount: { x: -0.92, y: -0.45, z: 0 } },
        { label: 'right', mount: { x: 0.92, y: -0.45, z: 0 } },
      ],
      mass: 1300,
      damageCapacity: 800,
      // Small turbo petrol engine; 6th reaches the top speed at the governed speed (no air drag).
      gearbox: { ratios: [3.6, 2.3, 1.65, 1.3, 1.12, 1], idleRpm: 750, peakRpm: 4800, maxRpm: 6500, lowRange: false, converterRatio: 2 },
      driveline: ROAD_DRIVELINE,
      // About 0.5 m above the ground, nose-heavy (transverse engine up front).
      centerOfMass: { x: 0, y: -0.16, z: -0.26 },
      body: [
        // Lower body, bumper to bumper: 17 cm off the ground.
        { halfExtents: { x: 0.89, y: 0.36, z: 2.25 }, center: { x: 0, y: -0.18, z: 0.025 } },
        // Cabin.
        { halfExtents: { x: 0.72, y: 0.295, z: 1.25 }, center: { x: 0, y: 0.475, z: 0.15 } },
      ],
      // City car: seat 58 cm off the ground, 33 cm over the floor; eyes about 1.25 m up.
      cockpit: {
        hip: { x: -0.36, y: -0.13, z: 0 },
        recline: 0.4,
        heel: { y: -0.46, z: -0.72 },
        wheel: { center: { x: -0.36, y: 0.22, z: -0.3 }, radius: 0.185, tilt: 0.4, ratio: 15 },
      },
      // Boot behind the cabin, inside the lower body.
      cargo: { center: { x: 0, y: -0.1, z: 1.82 }, halfExtents: { x: 0.6, y: 0.25, z: 0.37 }, maxMass: 300, maxVolume: 0.4 },
      wheelBase: 2.65,
      // Front-wheel drive.
      axles: [
        { z: -1.325, steer: 1, driven: true },
        { z: 1.325, steer: 0, driven: false },
      ],
      track: 1.54,
      wheelRadius: 0.32,
      wheelWidth: 0.21,
      mountHeight: 0,
      springSpacing: 0.5,
      lampY: 0,
      roadLayout: 'transverse',
      // Floor rails along the sills, under the engine and the tank.
      frame: { bottom: -0.53, top: -0.43 },
      // 1.5 L four across, just ahead of the front axle, the gearbox at its left end.
      engine: {
        center: { x: 0.1, y: -0.13, z: -1.45 },
        size: { x: 0.65, y: 0.58, z: 0.5 },
        bay: { center: { x: 0, y: -0.16, z: -1.625 }, size: { x: 1.5, y: 0.68, z: 1.05 } },
      },
      // 50 L plastic tank under the rear seat, ahead of the rear axle; filler on the right rear quarter.
      fuel: {
        capacity: 50,
        idleFlow: 0.7,
        fullFlow: 35,
        fillRate: 40,
        tanks: [{ shape: 'box', center: { x: 0, y: -0.42, z: 0.75 }, size: { x: 0.8, y: 0.2, z: 0.35 } }],
        filler: { x: 0.89, y: 0.05, z: 1.6 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // About 1.4 Hz with a 12 cm static sag; damping ratio ≈ 0.3 / 0.45.
      stiffness: 20,
      compression: 1.4,
      relaxation: 2,
      restLength: 0.51,
      maxTravel: 0.21,
      antiRoll: 20,
      rollCenter: 0.12,
      frictionSlip: 1.2,
      // 5600 N in all, on the front wheels.
      engineForce: 1400,
      maxSpeed: 52,
      reverseRatio: 0.35,
      reverseSpeed: 9.7,
      steerFadeSpeed: 52,
      brake: 45,
      handbrake: 100,
      coastBrake: 3,
      maxSteer: 0.6,
      highSpeedSteer: 0.2,
    },
  },
  independent: {
    category: 'offroad',
    spec: {
      ...RANGER_BODY,
      fuel: RANGER_FUEL,
      kind: 'independent',
      name: 'Independent 4x4',
      // Tow ball on a drop plate under the rear crossmember, at the standard height (`BALL_HEIGHT`).
      hitch: { kind: 'ball', mount: { x: 0, y: -0.2, z: 2.955 } },
      winches: [RANGER_WINCH],
      mass: 2100,
      gearbox: { ratios: [5.8, 4.4, 3.4, 2.66, 2.08, 1.63, 1.28, 1], idleRpm: 800, peakRpm: 4200, maxRpm: 5500, lowRange: true, converterRatio: 2 },
      // Engine and gearbox sit low between the arms, under the frame rails.
      centerOfMass: { x: 0, y: -0.05, z: 0 },
      // Spring mounts 13 cm up: the frame's top rides 0.65 m up on the smaller wheels.
      mountHeight: 0.13,
      springSpacing: 0.55,
    },
    tuning: {
      ...SHARED_DRIVE,
      ...RANGER_DRIVE,
      stiffness: 22,
      compression: 1.6,
      relaxation: 2.2,
      restLength: 0.5,
      maxTravel: 0.28,
      // Light sway bars and a raised roll center: it leans like the solid axle but no longer rolls
      // over in fast turns. Stiffer bars flatten the body without adding rollover margin.
      antiRoll: 15,
      rollCenter: 0.15,
    },
  },
  van: {
    category: 'van',
    spec: {
      ...VAN_BODY,
      // Independent front and rear (one suspension kind per vehicle).
      kind: 'independent',
      name: 'Panel van',
      // Tow ball under the rear doors, at the standard height (`BALL_HEIGHT`).
      hitch: { kind: 'ball', mount: { x: 0, y: -0.4, z: 3.28 } },
      mass: 2200,
      damageCapacity: 900,
      driveline: ROAD_DRIVELINE,
      wheelRadius: 0.36,
      wheelWidth: 0.235,
      // Spring mounts dropped below the frame: the body rides high on 4x4-length springs.
      mountHeight: -0.1,
      springSpacing: 0.55,
    },
    tuning: {
      ...VAN_DRIVE,
      // About 1.5 Hz with an 11 cm static sag; damping ratio ≈ 0.35 / 0.5. Sills about 33 cm off the ground.
      stiffness: 22,
      compression: 1.6,
      relaxation: 2.3,
      restLength: 0.5,
      // Enough travel not to bottom out over bumps at speed.
      maxTravel: 0.26,
      // Tall body: firm bars, and a roll center high enough that it leans in fast turns without rolling over.
      antiRoll: 25,
      rollCenter: 0.35,
      frictionSlip: 1.15,
      // 7000 N in all, on the rear wheels.
      engineForce: 1750,
      maxSpeed: 44,
      brake: 70,
      handbrake: 160,
      coastBrake: 5,
    },
  },
  van4x4: {
    category: 'van',
    spec: {
      ...VAN_BODY,
      // Lifted overland conversion: solid axles, lift brackets, all-terrain tires, sills about 52 cm off the ground.
      kind: 'solidAxle',
      name: 'Panel van 4x4',
      // Ball on a pintle hook, both drawbar trailers, on a deep drop plate (the lift): the ball at the standard height.
      hitch: { kind: 'combined', mount: { x: 0, y: -0.59, z: 3.31 } },
      mass: 2200,
      driveline: FULL_DRIVELINE,
      gearbox: { ...VAN_BODY.gearbox, lowRange: true },
      // Electric winch in a winch bumper, above the front tow eye.
      winches: [{ label: 'front', mount: { x: 0, y: 0, z: -2.88 } }],
      // Camper fit-out in the load box: the goods go in the garage under the bed.
      interior: CAMPER_FITOUT,
      // In the strips of body left beside the rear doors.
      tailLampPillars: { x: 0.91, y: 0.5, height: 0.5 },
      cargo: CAMPER_GARAGE,
      // Long-range 110 L tank in place of the 80 L one.
      fuel: {
        ...VAN_BODY.fuel,
        capacity: 110,
        tanks: [{ shape: 'box', center: { x: -0.4, y: -0.4, z: 0.6 }, size: { x: 0.7, y: 0.25, z: 0.75 } }],
      },
      wheelRadius: 0.4,
      wheelWidth: 0.27,
      axleMass: 230,
      // Springs out near the wheels: the lift puts the body high above the axles, it needs the roll stiffness.
      springSpacing: 0.72,
      // Lift brackets: spring tops dropped below the frame, so the springs keep the solid axle 4x4's length.
      springTopY: -0.22,
      seatY: 0.08,
      housingHalfExtents: { x: 0.56, y: 0.08, z: 0.08 },
      diffRadius: 0.17,
      // Scaled with the axle mass from the solid axle 4x4's.
      tireStiffness: 140000,
      tireDamping: 1450,
    },
    tuning: {
      ...VAN_DRIVE,
      // Static sag ≈ 12 cm; damping ratio ≈ 0.6 / 0.9: the tall body rocks on lighter dampers.
      stiffness: 20,
      compression: 2.8,
      relaxation: 4,
      restLength: 0.5,
      maxTravel: 0.3,
      // No bar, like the solid axle 4x4: on solid axles it rocks the tall body side to side over bumps. Panhard rods
      // raised with the lift.
      antiRoll: 0,
      rollCenter: 0.7,
      // 7600 N in all.
      engineForce: 1900,
      maxSpeed: 38,
      lowRangeRatio: 1.42,
      brake: 85,
      handbrake: 190,
      coastBrake: 6,
    },
  },
  solidAxle: SOLID_AXLE_4X4,
  truck: {
    category: 'truck',
    spec: {
      kind: 'solidAxle',
      name: 'Truck 6x6',
      // Pintle hook under the rear winch, about 0.7 m up.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.25, z: 3.62 } },
      // Hydraulic winches under the front bumper and the rear crossmember.
      winches: [
        { label: 'front', mount: { x: 0, y: 0.3, z: -3.75 } },
        { label: 'rear', mount: { x: 0, y: 0.3, z: 3.55 } },
      ],
      // Recovery points on the frame ends (about 0.85 m up), the rear one under the winch; side ones between the front and middle axles.
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.12, z: -3.67 } },
        // Under the pintle hook.
        { label: 'rear', mount: { x: 0, y: -0.5, z: 3.47 } },
        { label: 'left', mount: { x: -1.13, y: -0.1, z: -0.4 } },
        { label: 'right', mount: { x: 1.13, y: -0.1, z: -0.4 } },
      ],
      driveline: FULL_DRIVELINE,
      mass: 5200,
      damageCapacity: 1500,
      // Diesel: narrow rev band, so more, closer gears.
      gearbox: { ratios: [4.98, 4.12, 3.42, 2.88, 2.33, 1.89, 1.53, 1.24, 1], idleRpm: 650, peakRpm: 1900, maxRpm: 2600, lowRange: true, converterRatio: 1.9 },
      centerOfMass: { x: 0, y: 0.15, z: 0.2 },
      // About 7 L straight six under the cab, over the front axle, its top in the cab's engine tunnel.
      engine: {
        center: { x: 0, y: 0.305, z: -2.35 },
        size: { x: 0.8, y: 0.95, z: 1.15 },
        bay: { center: { x: 0, y: 0.275, z: -2.5 }, size: { x: 1.2, y: 1.25, z: 1.6 } },
        transferDrop: 0.48,
      },
      frame: { bottom: -0.16, top: 0 },
      body: [
        // Frame rails and lower body, bumper to tail.
        { halfExtents: { x: 1.1, y: 0.3, z: 3.6 }, center: { x: 0, y: 0.3, z: -0.1 } },
        // Cab, ahead of the bed.
        { halfExtents: { x: 1.05, y: 0.55, z: 0.9 }, center: { x: 0, y: 1.15, z: -2.6 } },
        // Cargo box.
        { halfExtents: { x: 1.15, y: 0.6, z: 2.1 }, center: { x: 0, y: 1.2, z: 1.3 } },
      ],
      // Over the front axle, beside the engine tunnel. Upright truck seat (10°), thighs level: the floor
      // sits low in the body so the head clears the low roof; a big wheel lying back.
      cockpit: {
        hip: { x: -0.68, y: 0.73, z: -2.55 },
        recline: 0.17,
        heel: { y: 0.3, z: -3.05 },
        wheel: { center: { x: -0.68, y: 1.12, z: -2.95 }, radius: 0.23, tilt: 0.9, ratio: 20 },
      },
      // Inside the cargo box.
      cargo: { center: { x: 0, y: 1.2, z: 1.3 }, halfExtents: { x: 1.05, y: 0.55, z: 2 }, maxMass: 6000, maxVolume: 8 },
      // Front axle to the middle of the rear tandem.
      wheelBase: 4.1,
      // Steered front axle, tandem rear bogie: 6x4, all six wheels with all-wheel drive.
      axles: [
        { z: -2.1, steer: 1, driven: false },
        { z: 1.3, steer: 0, driven: true },
        { z: 2.7, steer: 0, driven: true },
      ],
      track: 1.95,
      wheelRadius: 0.55,
      wheelWidth: 0.4,
      // Truck axles with their twin-bead tires and hub reduction: heavy.
      axleMass: 700,
      springSpacing: 0.75,
      springTopY: 0.1,
      seatY: 0.1,
      housingHalfExtents: { x: 0.65, y: 0.1, z: 0.1 },
      diffRadius: 0.2,
      // Stiffness and damping scaled with the axle mass: about the 4x4's tire frequency.
      tireStiffness: 400000,
      tireDamping: 4000,
      // 300 L aluminium saddle tank on the left rail, between the front axle and the rear bogie. Diesel.
      fuel: {
        capacity: 300,
        idleFlow: 2.5,
        fullFlow: 80,
        fillRate: 100,
        tanks: [{ shape: 'cylinder', center: { x: -0.8, y: 0.05, z: -0.4 }, size: { x: 0.56, y: 0.56, z: 1.4 } }],
        filler: { x: -0.95, y: 0.33, z: -0.75 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // Six springs share the load: static sag ≈ 9.81 / (6 · stiffness).
      stiffness: 13,
      compression: 2.2,
      relaxation: 3,
      restLength: 0.55,
      maxTravel: 0.3,
      antiRoll: 25,
      rollCenter: 0.55,
      // Per wheel with all six driven (four share it in 6x4), for about 7.3 t.
      engineForce: 3200,
      maxSpeed: 28,
      reverseSpeed: 6.9,
      steerFadeSpeed: 18,
      brake: 180,
      handbrake: 450,
      coastBrake: 12,
      maxSteer: 0.55,
      steerRate: 1.4,
    },
  },
  tractor: {
    category: 'truck',
    spec: {
      kind: 'solidAxle',
      name: 'Road tractor 4x2',
      // Headlights in the bumper, tail lamps on a bar across the frame end.
      lampY: -0.2,
      tailLamps: { x: 0.9, y: 0.02 },
      // Low fifth wheel just ahead of the drive axle, about 1.1 m up: low semitrailers.
      hitch: { kind: 'fifthLow', mount: { x: 0, y: 0.365, z: 1.6 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.25, z: -3.1 } },
        { label: 'rear', mount: { x: 0, y: -0.12, z: 2.6 } },
        // Side ones on the cab steps.
        { label: 'left', mount: { x: -1.25, y: -0.2, z: -2.5 } },
        { label: 'right', mount: { x: 1.25, y: -0.2, z: -2.5 } },
      ],
      // Road truck: rear-wheel drive, a lockable rear differential, no transfer case.
      driveline: { allWheelDrive: false, diffLock: true },
      mass: 6200,
      damageCapacity: 1500,
      // About 330 kW: a loaded 40 t train holds about 55 km/h up a 5 % grade. A close-ratio box: the converter
      // multiplies the torque at launch.
      gearbox: { ratios: [2.6, 2.2, 1.85, 1.55, 1.3, 1.12, 1], idleRpm: 600, peakRpm: 1500, maxRpm: 2100, lowRange: false, converterRatio: 1.9 },
      // Engine under the cab: nose-heavy without a trailer (about 60 % on the front axle).
      centerOfMass: { x: 0, y: 0.35, z: -0.1 },
      // About 13 L straight six under the cab, the front axle under its shallow sump, up into the cab's
      // engine tunnel; the gearbox behind the cab.
      engine: {
        center: { x: 0, y: 0.235, z: -1.66 },
        size: { x: 0.9, y: 1.1, z: 1.4 },
        bay: { center: { x: 0, y: 0.25, z: -1.9 }, size: { x: 1.2, y: 1.4, z: 2.0 } },
      },
      frame: { bottom: -0.15, top: 0.11 },
      body: [
        // Frame rails, bumper to tail: their top stays under the semitrailers' floor; the tail ends just
        // behind the drive wheels.
        { halfExtents: { x: 0.5, y: 0.13, z: 2.875 }, center: { x: 0, y: -0.02, z: -0.275 } },
        // Cab over the engine.
        { halfExtents: { x: 1.25, y: 1.3, z: 1.1 }, center: { x: 0, y: 1.25, z: -2 } },
        // Front bumper and steps, under the cab.
        { halfExtents: { x: 1.25, y: 0.3, z: 0.6 }, center: { x: 0, y: -0.25, z: -2.5 } },
      ],
      // Cab-over: floor 1.35 m up, beside the engine tunnel; upright truck seat (10°), thighs level, eyes
      // about 2.5 m up, a wheel lying back.
      cockpit: {
        hip: { x: -0.7, y: 0.98, z: -2.15 },
        recline: 0.17,
        heel: { y: 0.55, z: -2.65 },
        wheel: { center: { x: -0.7, y: 1.37, z: -2.55 }, radius: 0.225, tilt: 0.9, ratio: 20 },
      },
      wheelBase: 3.7,
      axles: [
        { z: -1.8, steer: 1, driven: false },
        { z: 1.9, steer: 0, driven: true },
      ],
      track: 2,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      // Drive axle with twin wheels: heavy, which also keeps the stiff tires stable at the physics step.
      axleMass: 900,
      springSpacing: 0.8,
      springTopY: 0.1,
      seatY: 0.1,
      housingHalfExtents: { x: 0.65, y: 0.1, z: 0.1 },
      diffRadius: 0.2,
      // Twin rear tires and a fifth wheel's load: stiff, and damped for the axle mass.
      tireStiffness: 1000000,
      tireDamping: 7300,
      // 400 L tank on the left rail, behind the cab. Diesel.
      fuel: {
        capacity: 400,
        idleFlow: 2.5,
        fullFlow: 90,
        fillRate: 120,
        tanks: [{ shape: 'cylinder', center: { x: -0.85, y: -0.1, z: 0 }, size: { x: 0.6, y: 0.6, z: 1.5 } }],
        filler: { x: -1.05, y: 0.2, z: -0.3 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      stiffness: 16,
      compression: 2.4,
      relaxation: 3.3,
      restLength: 0.45,
      maxTravel: 0.22,
      antiRoll: 25,
      // Up near the fifth wheel: the semitrailer's side push comes in there.
      rollCenter: 1,
      // Per wheel, 48 kN in all in 1st, 18.5 kN in top gear: built to pull a loaded semitrailer, about 40 t.
      engineForce: 12000,
      maxSpeed: 25,
      reverseSpeed: 6.9,
      steerFadeSpeed: 18,
      brake: 400,
      handbrake: 700,
      coastBrake: 15,
      maxSteer: 0.6,
      steerRate: 1.4,
      // A loaded semitrailer tips the train over in a turn taken too fast: the assist keeps it on its wheels.
      rollAssist: 60,
    },
  },
  bogieCarrier: {
    category: 'truck',
    use: 'work',
    spec: {
      kind: 'tracked',
      name: 'Bogie tracked carrier',
      // A compact rubber-tracked carrier: 5.3 m long, 2.6 m wide; three bogies a side, 0.6 m belts.
      // Ground at rest about 1 m under the chassis origin.
      mass: 9000,
      damageCapacity: 1800,
      driveline: { allWheelDrive: false, diffLock: false },
      gearbox: { ratios: [1], idleRpm: 800, peakRpm: 2000, maxRpm: 2400, lowRange: true, converterRatio: 1 },
      // 130 kW diesel, about 110 kW at the sprockets; 12 km/h, 6 km/h in low range.
      transmission: { kind: 'hydrostatic', power: 110000, maxForce: 70000, maxSpeed: 3.3, lowRangeRatio: 2 },
      centerOfMass: { x: 0, y: 0, z: 0 },
      hitch: { kind: 'hook', mount: { x: 0, y: -0.2, z: 2.65 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.1, z: -2.65 } },
        { label: 'rear', mount: { x: 0, y: 0.05, z: 2.62 } },
        { label: 'left', mount: { x: -1.3, y: 0.3, z: 0 } },
        { label: 'right', mount: { x: 1.3, y: 0.3, z: 0 } },
      ],
      // Diesel ahead on the right, beside the cab.
      engine: {
        center: { x: 0.65, y: 0.85, z: -1.75 },
        size: { x: 0.8, y: 0.7, z: 1.0 },
        bay: { center: { x: 0.65, y: 0.9, z: -1.7 }, size: { x: 1.15, y: 0.85, z: 1.7 } },
      },
      // Up to the deck, between the drums.
      frame: { bottom: -0.45, top: 0.15, front: -2.15, rear: 2.15 },
      // In the deck's ends, outboard.
      lamps: { head: { x: 1.0, y: 0.3, z: -2.6 }, tail: { x: 1.0, y: 0.3, z: 2.6 } },
      // On the cab roof, at its rear edge.
      beacons: [{ x: -0.65, y: 2.15, z: -1.25 }],
      body: [
        // Deck over the tracks, full width.
        { halfExtents: { x: 1.3, y: 0.15, z: 2.6 }, center: { x: 0, y: 0.3, z: 0 } },
        // Cab, front left.
        { halfExtents: { x: 0.6, y: 0.85, z: 0.75 }, center: { x: -0.65, y: 1.3, z: -1.8 } },
        // Engine hood, front right.
        { halfExtents: { x: 0.6, y: 0.45, z: 0.9 }, center: { x: 0.65, y: 0.9, z: -1.65 } },
      ],
      cockpit: {
        hip: { x: -0.65, y: 0.9, z: -1.7 },
        recline: 0.2,
        heel: { y: 0.5, z: -2.25 },
        wheel: { center: { x: -0.65, y: 1.25, z: -2.12 }, radius: 0.17, tilt: 0.8, ratio: 18 },
      },
      // Flat deck behind the cab and the engine.
      cargo: { center: { x: 0, y: 0.85, z: 0.85 }, halfExtents: { x: 1.25, y: 0.4, z: 1.7 }, maxMass: 6000, maxVolume: 9 },
      wheelBase: 2.9,
      // Three bogies a side, 1.2 m apart, each two road wheels 0.5 m apart.
      axles: [-1.45, -0.95, -0.25, 0.25, 0.95, 1.45].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.0,
      wheelRadius: 0.25,
      wheelWidth: 0.6,
      // The beams' springs, inboard of the road wheels.
      springSpacing: 0.62,
      mountHeight: -0.45,
      sprocket: { y: -0.35, z: 2.0, radius: 0.36 },
      idler: { y: -0.29, z: -2.0, radius: 0.3 },
      suspension: { kind: 'coil' },
      bogies: { swing: 0.12 },
      fuel: {
        capacity: 200,
        idleFlow: 2.5,
        fullFlow: 40,
        fillRate: 100,
        tanks: [{ shape: 'box', center: { x: 0, y: -0.15, z: 0 }, size: { x: 0.7, y: 0.4, z: 0.8 } }],
        filler: { x: -1.3, y: 0.45, z: 0 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // A coil-over per beam: static sag ≈ 9.81 / (12 · stiffness), about 5 cm.
      stiffness: 18,
      compression: 2.2,
      relaxation: 2.8,
      restLength: 0.3,
      maxTravel: 0.14,
      antiRoll: 0,
      rollCenter: 0.3,
      frictionSlip: 1,
      maxSpeed: 3.3,
      lowRangeRatio: 2,
    },
  },
  heavyTractor: {
    category: 'truck',
    spec: {
      kind: 'solidAxle',
      name: 'Heavy tractor 6x4',
      lampY: -0.2,
      tailLamps: { x: 0.9, y: 0 },
      // Height-adjustable fifth wheel ahead of the rear bogie, at its high level about 1.4 m up (1.1 m lowered):
      // the frame stays under both semitrailer floors.
      hitch: { kind: 'fifthCombined', mount: { x: 0, y: 0.47, z: 1.8 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.25, z: -3.35 } },
        { label: 'rear', mount: { x: 0, y: -0.12, z: 3.35 } },
        { label: 'left', mount: { x: -1.25, y: -0.2, z: -2.75 } },
        { label: 'right', mount: { x: 1.25, y: -0.2, z: -2.75 } },
      ],
      driveline: { allWheelDrive: false, diffLock: true },
      mass: 7600,
      damageCapacity: 1800,
      // About 370 kW, the same close-ratio box, and a low range for the loaded climbs.
      gearbox: { ratios: [2.6, 2.2, 1.85, 1.55, 1.3, 1.12, 1], idleRpm: 600, peakRpm: 1400, maxRpm: 2000, lowRange: true, converterRatio: 1.9 },
      centerOfMass: { x: 0, y: 0.35, z: -0.2 },
      // About 16 L straight six under the cab, the front axle under its shallow sump.
      engine: {
        center: { x: 0, y: 0.132, z: -1.85 },
        size: { x: 0.95, y: 1.15, z: 1.5 },
        bay: { center: { x: 0, y: 0.2, z: -2.1 }, size: { x: 1.2, y: 1.5, z: 2.1 } },
      },
      frame: { bottom: -0.18, top: 0.08 },
      body: [
        { halfExtents: { x: 0.5, y: 0.13, z: 3.35 }, center: { x: 0, y: -0.05, z: 0 } },
        { halfExtents: { x: 1.25, y: 1.4, z: 1.15 }, center: { x: 0, y: 1.4, z: -2.2 } },
        { halfExtents: { x: 1.25, y: 0.3, z: 0.6 }, center: { x: 0, y: -0.25, z: -2.75 } },
      ],
      // As the road tractor's, over its front axle; a 50 cm wheel.
      cockpit: {
        hip: { x: -0.7, y: 0.98, z: -2.4 },
        recline: 0.17,
        heel: { y: 0.55, z: -2.9 },
        wheel: { center: { x: -0.7, y: 1.37, z: -2.8 }, radius: 0.25, tilt: 0.9, ratio: 22 },
      },
      wheelBase: 4.075,
      // Steered front axle, tandem drive bogie: 6x4.
      axles: [
        { z: -2, steer: 1, driven: false },
        { z: 1.4, steer: 0, driven: true },
        { z: 2.75, steer: 0, driven: true },
      ],
      track: 2.05,
      wheelRadius: 0.55,
      wheelWidth: 0.4,
      axleMass: 700,
      springSpacing: 0.8,
      springTopY: 0.1,
      seatY: 0.1,
      housingHalfExtents: { x: 0.65, y: 0.1, z: 0.1 },
      diffRadius: 0.2,
      tireStiffness: 900000,
      tireDamping: 6000,
      fuel: {
        capacity: 600,
        idleFlow: 3,
        fullFlow: 110,
        fillRate: 150,
        tanks: [
          { shape: 'cylinder', center: { x: -0.85, y: -0.1, z: -0.2 }, size: { x: 0.6, y: 0.6, z: 1.3 } },
          { shape: 'cylinder', center: { x: 0.85, y: -0.1, z: -0.2 }, size: { x: 0.6, y: 0.6, z: 1.3 } },
        ],
        filler: { x: -1.05, y: 0.2, z: -0.5 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      stiffness: 13,
      compression: 2.2,
      relaxation: 3,
      restLength: 0.55,
      maxTravel: 0.25,
      antiRoll: 25,
      // Up near the fifth wheel: the semitrailer's side push comes in there.
      rollCenter: 1,
      // Per wheel, 55 kN in all in 1st, 21 kN in top gear.
      engineForce: 9200,
      maxSpeed: 25,
      reverseSpeed: 6.9,
      lowRangeRatio: 1.8,
      steerFadeSpeed: 16,
      brake: 400,
      handbrake: 800,
      coastBrake: 15,
      maxSteer: 0.55,
      steerRate: 1.3,
      rollAssist: 60,
    },
  },
  fastBogie: {
    category: 'truck',
    spec: {
      kind: 'tracked',
      name: 'Fast bogie carrier',
      // A fast tracked carrier (Kurganmashzavod TM-140 proportions), its six road wheels a side paired on
      // three bogies, each rocking on the end of a torsion arm: 7.6 m long, 3.1 m wide, 3.1 m tall; 0.55 m
      // belts on a 2.5 m gauge. The cab ahead, 10 cm clear of the tracks' top run; behind it a low hull band
      // as clear, and on it the engine block and the cargo platform's, as tall as the cab. Ground at rest about 0.95 m under the chassis origin, 0.45 m clearance under the hull.
      // 11 t empty, up to 4 t on the platform.
      mass: 11000,
      damageCapacity: 2000,
      driveline: { allWheelDrive: false, diffLock: false },
      // 185 kW diesel (17 kW/t), torque converter and 4-speed automatic: 45 km/h in 4th, 17 km/h in 1st.
      gearbox: { ratios: [2.6, 1.7, 1.25, 1], idleRpm: 800, peakRpm: 2100, maxRpm: 2600, lowRange: false, converterRatio: 2 },
      // Propshaft back to a double differential between the rear sprockets: 52 kN in 1st (about 155 kW at the
      // sprockets at peak torque), the tracks 1.1 m/s apart at full steer and governed speed.
      transmission: { kind: 'mechanical', maxForce: 52000, steerSpeed: 1.1 },
      centerOfMass: { x: 0, y: 0.35, z: -0.1 },
      // Pintle hook in the hull band's tail, under the rear tow eye.
      hitch: { kind: 'hook', mount: { x: 0, y: 0.36, z: 4.0 } },
      towPoints: [
        // In the cab's nose and the hull band's tail, centered.
        { label: 'front', mount: { x: 0, y: 0.55, z: -3.65 } },
        { label: 'rear', mount: { x: 0, y: 0.52, z: 3.95 } },
        // On the hull band's flanks, well clear of the belts' top run (0.3 m under).
        { label: 'left', mount: { x: -1.55, y: 0.5, z: 0 } },
        { label: 'right', mount: { x: 1.55, y: 0.5, z: 0 } },
      ],
      // Diesel on the frame in the block between the cab and the platform, the gearbox behind it.
      engine: {
        center: { x: 0, y: 0.87, z: -1.2 },
        size: { x: 0.9, y: 0.7, z: 0.8 },
        bay: { center: { x: 0, y: 0.89, z: -0.95 }, size: { x: 1.4, y: 0.8, z: 1.4 } },
      },
      // Rails in the hull band, nose to tail: the engine on them, the drive and the tank under them.
      frame: { bottom: 0.4, top: 0.5, front: -3.3, rear: 3.85 },
      // Heads low in the nose's face; tails in the tail's corners.
      lamps: { head: { x: 1.2, y: 0.8, z: -3.65 }, tail: { x: 1.3, y: 0.8, z: 3.95 } },
      body: [
        // Lower hull between the tracks, 0.45 m over the ground; its ends within the drums' reach.
        { halfExtents: { x: 0.9, y: 0.4, z: 2.95 }, center: { x: 0, y: -0.1, z: 0 } },
        // Behind it, higher off the ground, round the transfer box between the sprockets.
        { halfExtents: { x: 0.9, y: 0.345, z: 0.225 }, center: { x: 0, y: -0.045, z: 3.175 } },
        // Cab, from just over the tracks to 3.1 m over the ground; its front no further than 0.5 m ahead of the
        // idlers, or it digs into a bank the belts climb.
        { halfExtents: { x: 1.55, y: 0.925, z: 1.0 }, center: { x: 0, y: 1.225, z: -2.65 } },
        // Hull band over the tracks behind it, 30 cm high.
        { halfExtents: { x: 1.55, y: 0.15, z: 2.8 }, center: { x: 0, y: 0.45, z: 1.15 } },
        // Engine block on it, lower than the cab.
        { halfExtents: { x: 1.5, y: 0.61, z: 0.79 }, center: { x: 0, y: 1.21, z: -0.86 } },
        // The platform block, as tall as the cab.
        { halfExtents: { x: 1.55, y: 0.775, z: 2.01 }, center: { x: 0, y: 1.375, z: 1.94 } },
      ],
      // Driver ahead on the left, the pedals low in the hull band, about level with the tracks' top.
      cockpit: {
        hip: { x: -0.75, y: 0.8, z: -2.75 },
        recline: 0.2,
        heel: { y: 0.35, z: -3.25 },
        wheel: { center: { x: -0.75, y: 1.15, z: -3.1 }, radius: 0.18, tilt: 0.8, ratio: 16 },
      },
      // Platform on the hull band, up to its block's roof.
      cargo: { center: { x: 0, y: 1.375, z: 1.95 }, halfExtents: { x: 1.45, y: 0.725, z: 1.9 }, maxMass: 4000, maxVolume: 16 },
      wheelBase: 4.6,
      // Three bogies a side, each two road wheels 0.9 m apart, 0.95 m between bogies.
      axles: [-2.3, -1.4, -0.45, 0.45, 1.4, 2.3].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.5,
      wheelRadius: 0.35,
      wheelWidth: 0.55,
      // The arms' pivots, inboard of the road wheels.
      springSpacing: 0.8,
      mountHeight: -0.37,
      // High drums: the belts' top run 1.1 m over the ground, under the hull's flanks. Sprockets at the back.
      sprocket: { y: -0.18, z: 3.13, radius: 0.32 },
      idler: { y: -0.16, z: -3.16, radius: 0.3 },
      // 40 cm arms trailing 26° down, a bogie on each one's end; dampers on the front and rear bogies.
      suspension: { kind: 'torsion', armLength: 0.4, armAngle: 0.45, damped: [0, 1, 4, 5] },
      bogies: { swing: 0.12 },
      fuel: {
        capacity: 450,
        idleFlow: 3.5,
        fullFlow: 60,
        fillRate: 100,
        // Under the platform's floor: over the propshaft and the torsion bars, under the frame.
        tanks: [{ shape: 'box', center: { x: 0, y: 0.23, z: 1.925 }, size: { x: 1.2, y: 0.26, z: 1.65 } }],
        filler: { x: -1.55, y: 0.75, z: 1.6 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // A torsion arm per bogie: static sag ≈ 9.81 / (12 · stiffness), about 6 cm.
      stiffness: 14,
      compression: 1.8,
      relaxation: 2.4,
      restLength: 0.3,
      maxTravel: 0.18,
      antiRoll: 0,
      rollCenter: 0.3,
      frictionSlip: 1,
      maxSpeed: 12.5,
      lowRangeRatio: 1,
      // Reverse: about 1st gear's pull, up to 13 km/h.
      reverseRatio: 1,
      reverseSpeed: 3.6,
    },
  },
  rigidTruck: {
    category: 'truck',
    spec: {
      kind: 'solidAxle',
      name: 'Rigid truck 6x4',
      lampY: -0.2,
      // On the box's rear bumper, under its floor.
      tailLamps: { x: 1, y: 0.07 },
      // Pintle hook under the box, 1.25 m ahead of its tail, about 0.7 m up (the chassis rides about 0.9 m): a drawbar trailer's eye reaches it under the floor.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.2, z: 3.75 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.25, z: -4.9 } },
        { label: 'rear', mount: { x: 0, y: -0.3, z: 4.9 } },
        { label: 'left', mount: { x: -1.25, y: -0.2, z: -3.3 } },
        { label: 'right', mount: { x: 1.25, y: -0.2, z: -3.3 } },
      ],
      driveline: { allWheelDrive: false, diffLock: true },
      mass: 8200,
      damageCapacity: 1700,
      // About 300 kW: the heavy tractor's close-ratio box, for a 40 t train.
      gearbox: { ratios: [2.6, 2.2, 1.85, 1.55, 1.3, 1.12, 1], idleRpm: 600, peakRpm: 1400, maxRpm: 2000, lowRange: true, converterRatio: 1.9 },
      // Engine under the cab, a box over the tandem: about a third of the weight on the steered axle.
      centerOfMass: { x: 0, y: 0.6, z: -0.65 },
      // About 12 L straight six under the cab, the front axle under its shallow sump.
      engine: {
        center: { x: 0, y: 0.098, z: -3.815 },
        size: { x: 0.9, y: 1.05, z: 1.35 },
        bay: { center: { x: 0, y: 0.175, z: -3.875 }, size: { x: 1.2, y: 1.45, z: 1.85 } },
      },
      frame: { bottom: -0.21, top: 0.07 },
      body: [
        // Frame rails and the box's subframe, bumper to the hook: the trailer's drawbar runs on under the box.
        { halfExtents: { x: 0.5, y: 0.2, z: 4.25 }, center: { x: 0, y: -0.01, z: -0.65 } },
        // Cab over the engine.
        { halfExtents: { x: 1.25, y: 1.4, z: 1.025 }, center: { x: 0, y: 1.4, z: -3.975 } },
        // Front bumper and steps, under the cab.
        { halfExtents: { x: 1.25, y: 0.3, z: 0.6 }, center: { x: 0, y: -0.25, z: -4.4 } },
        // Curtain-sider box, floor 1.1 m up like the trailer's, roof at 4 m; it overhangs the hook.
        { halfExtents: { x: 1.28, y: 1.45, z: 3.925 }, center: { x: 0, y: 1.64, z: 1.075 } },
      ],
      // As the road tractor's, over its front axle.
      cockpit: {
        hip: { x: -0.7, y: 0.98, z: -4.05 },
        recline: 0.17,
        heel: { y: 0.55, z: -4.55 },
        wheel: { center: { x: -0.7, y: 1.37, z: -4.45 }, radius: 0.225, tilt: 0.9, ratio: 20 },
      },
      // Inside the box.
      cargo: { center: { x: 0, y: 1.64, z: 1.1 }, halfExtents: { x: 1.22, y: 1.4, z: 3.8 }, maxMass: 11000, maxVolume: 50 },
      wheelBase: 5.5,
      // Steered front axle, tandem drive bogie far back under the box: 6x4.
      axles: [
        { z: -3.95, steer: 1, driven: false },
        { z: 0.875, steer: 0, driven: true },
        { z: 2.225, steer: 0, driven: true },
      ],
      track: 2.05,
      wheelRadius: 0.5,
      wheelWidth: 0.38,
      axleMass: 700,
      springSpacing: 0.8,
      springTopY: 0.1,
      seatY: 0.1,
      housingHalfExtents: { x: 0.65, y: 0.1, z: 0.1 },
      diffRadius: 0.2,
      tireStiffness: 900000,
      tireDamping: 6000,
      // 400 L tank on the left rail, between the axles. Diesel.
      fuel: {
        capacity: 400,
        idleFlow: 2.5,
        fullFlow: 90,
        fillRate: 120,
        tanks: [{ shape: 'cylinder', center: { x: -0.85, y: -0.1, z: -0.5 }, size: { x: 0.6, y: 0.6, z: 1.5 } }],
        filler: { x: -1.05, y: 0.2, z: -0.8 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      stiffness: 13,
      compression: 2.2,
      relaxation: 3,
      restLength: 0.55,
      maxTravel: 0.25,
      antiRoll: 25,
      rollCenter: 1,
      engineForce: 9200,
      maxSpeed: 25,
      reverseSpeed: 6.9,
      lowRangeRatio: 1.8,
      steerFadeSpeed: 16,
      brake: 400,
      handbrake: 800,
      coastBrake: 15,
      maxSteer: 0.5,
      steerRate: 1.3,
      rollAssist: 60,
    },
  },
  carrier: {
    category: 'truck',
    use: 'work',
    spec: {
      kind: 'tracked',
      name: 'Tracked carrier',
      // About a 12 t tracked carrier's size: 6.9 m long, 3 m wide, 3.3 m tall; 0.75 m rubber belts.
      // Ground at rest about 1 m under the chassis origin.
      mass: 13500,
      damageCapacity: 2500,
      // Both belts always driven, each up to its own grip: no driver options.
      driveline: { allWheelDrive: false, diffLock: false },
      // The diesel's speeds only: it turns the pumps, the hydrostatic drive does the rest.
      gearbox: { ratios: [1], idleRpm: 800, peakRpm: 1700, maxRpm: 2100, lowRange: true, converterRatio: 1 },
      // 205 kW diesel, about 150 kW at the sprockets; 12 km/h, or 6 km/h with twice the pull in low range
      // (about 0.75 g empty in high range: enough to pivot on firm ground).
      transmission: { kind: 'hydrostatic', power: 150000, maxForce: 100000, maxSpeed: 3.4, lowRangeRatio: 2 },
      centerOfMass: { x: 0, y: -0.1, z: 0 },
      hitch: { kind: 'hook', mount: { x: 0, y: -0.3, z: 3.5 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.3, z: -3.45 } },
        { label: 'rear', mount: { x: 0, y: 0, z: 3.45 } },
        { label: 'left', mount: { x: -1.5, y: -0.1, z: 0 } },
        { label: 'right', mount: { x: 1.5, y: -0.1, z: 0 } },
      ],
      // Diesel ahead on the right, beside the cab.
      engine: {
        center: { x: 0.8, y: 0.95, z: -2.3 },
        size: { x: 0.9, y: 0.9, z: 1.2 },
        bay: { center: { x: 0.8, y: 0.975, z: -2.2 }, size: { x: 1.3, y: 1.05, z: 2.3 } },
      },
      // Up to the deck, between the drums: nothing past the belts' ends.
      frame: { bottom: -0.4, top: 0.15, front: -2.6, rear: 2.6 },
      // In the deck's ends, outboard.
      lamps: { head: { x: 1.1, y: 0.3, z: -3.45 }, tail: { x: 1.2, y: 0.3, z: 3.45 } },
      // On the cab roof, at its rear edge.
      beacons: [{ x: -0.8, y: 2.25, z: -1.8 }],
      body: [
        // Deck over the tracks, full width.
        { halfExtents: { x: 1.5, y: 0.15, z: 3.45 }, center: { x: 0, y: 0.3, z: 0 } },
        // Cab, front left.
        { halfExtents: { x: 0.7, y: 0.9, z: 0.9 }, center: { x: -0.8, y: 1.35, z: -2.5 } },
        // Engine hood, front right.
        { halfExtents: { x: 0.7, y: 0.5, z: 1.15 }, center: { x: 0.8, y: 0.95, z: -2.25 } },
        // Dump bed behind the cab and the engine (see `tipper`): floor, sides, headboard, its two sills resting on
        // the deck (the ram lies between them, under the floor), gate.
        { halfExtents: { x: 1.45, y: 0.05, z: 2.05 }, center: { x: 0, y: 0.8, z: 1.35 } },
        { halfExtents: { x: 0.03, y: 0.39, z: 2.05 }, center: { x: -1.42, y: 1.24, z: 1.35 } },
        { halfExtents: { x: 0.03, y: 0.39, z: 2.05 }, center: { x: 1.42, y: 1.24, z: 1.35 } },
        { halfExtents: { x: 1.39, y: 0.44, z: 0.03 }, center: { x: 0, y: 1.29, z: -0.67 } },
        { halfExtents: { x: 0.08, y: 0.14, z: 2.05 }, center: { x: -0.7, y: 0.61, z: 1.35 } },
        { halfExtents: { x: 0.08, y: 0.14, z: 2.05 }, center: { x: 0.7, y: 0.61, z: 1.35 } },
        { halfExtents: { x: 1.39, y: 0.37, z: 0.03 }, center: { x: 0, y: 1.23, z: 3.37 } },
      ],
      // Upright seat in the cab, the controls ahead.
      cockpit: {
        hip: { x: -0.8, y: 0.95, z: -2.4 },
        recline: 0.2,
        heel: { y: 0.5, z: -2.95 },
        wheel: { center: { x: -0.8, y: 1.3, z: -2.82 }, radius: 0.17, tilt: 0.8, ratio: 18 },
      },
      // Inside the dump bed, up to its sides' top: about 8.6 m³, 8 usable.
      cargo: { center: { x: 0, y: 1.24, z: 1.35 }, halfExtents: { x: 1.38, y: 0.39, z: 1.99 }, maxMass: 12000, maxVolume: 8 },
      // Rear tipper: hinged under the floor's back edge, 50° in about 12 s up and 9 s down. Underbody lift: one
      // single-stage ram lying between the sills, from a bracket on the deck to a lug under the floor. The gate
      // hangs from the sides' tops: latched with the bed down, free once it lifts.
      tipper: {
        body: [3, 4, 5, 6, 7, 8],
        hinge: { y: 0.75, z: 3.4, radius: 0.05 },
        maxAngle: 0.87,
        raiseRate: 0.075,
        lowerRate: 0.1,
        accel: 0.15,
        ram: { base: { x: 0, y: 0.56, z: 0.6 }, rod: { x: 0, y: 0.63, z: 2.0 }, stages: 2, radius: 0.09, step: 0.035 },
        gate: { body: 9, hinge: { y: 1.63, z: 3.37, radius: 0.035 }, maxOpen: 1.2, latchAngle: 0.05 },
      },
      // First to last road wheel.
      wheelBase: 3.5,
      // Six road wheels a side, 0.7 m apart, none steered, all driven through the belt.
      axles: [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.25,
      wheelRadius: 0.3,
      wheelWidth: 0.75,
      // Springs inboard of the road wheels, under the frame's brackets.
      springSpacing: 0.74,
      mountHeight: -0.4,
      // Raised drums: the belt runs climb about 30° up to them, onto logs and steps up to about 0.5 m.
      sprocket: { y: -0.25, z: 2.35, radius: 0.42 },
      idler: { y: -0.19, z: -2.35, radius: 0.36 },
      suspension: { kind: 'coil' },
      fuel: {
        capacity: 300,
        idleFlow: 3,
        fullFlow: 55,
        fillRate: 100,
        tanks: [{ shape: 'box', center: { x: 0, y: -0.1, z: -1.0 }, size: { x: 0.5, y: 0.45, z: 1.4 } }],
        filler: { x: -1.45, y: 0.45, z: -1.0 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // Twelve road wheels share the load: static sag ≈ 9.81 / (12 · stiffness), about 4 cm.
      stiffness: 20,
      compression: 2.2,
      relaxation: 2.8,
      restLength: 0.3,
      maxTravel: 0.16,
      // A coil-over per road wheel: nothing ties the sides.
      antiRoll: 0,
      rollCenter: 0.3,
      // Rubber belt on firm ground, along the belt (see `TrackedVehicle` for across).
      frictionSlip: 1,
      maxSpeed: 3.4,
      lowRangeRatio: 2,
    },
  },
  fastTracked: {
    category: 'truck',
    use: 'military',
    spec: {
      kind: 'tracked',
      name: 'Light tracked carrier',
      // A light tracked troop carrier (Patria TRACKX proportions): 7.2 m long, 2.95 m wide, 2 m to the roof,
      // 2.5 m over the turret; 0.55 m belts on a 2.4 m gauge, six big road wheels a side on torsion bars.
      // Driver's cab ahead, the engine behind it, the troop compartment at the back under a remote turret.
      // Ground at rest about 0.95 m under the chassis origin, 0.5 m clearance under the hull.
      // 15 t: about 12 t empty, crew, troops and kit on top.
      mass: 15000,
      damageCapacity: 2200,
      driveline: { allWheelDrive: false, diffLock: false },
      // 240 kW diesel (16 kW/t), torque converter and 4-speed automatic: 45 km/h in 4th, 17 km/h in 1st.
      gearbox: { ratios: [2.6, 1.7, 1.25, 1], idleRpm: 800, peakRpm: 2100, maxRpm: 2600, lowRange: false, converterRatio: 2 },
      // Propshaft forward to a double differential between the front sprockets: 64 kN in 1st (about 200 kW at the
      // sprockets at peak torque), the tracks 1.25 m/s apart at full steer and governed speed (30°/s pivot).
      transmission: { kind: 'mechanical', maxForce: 64000, steerSpeed: 1.25 },
      centerOfMass: { x: 0, y: 0.1, z: -0.1 },
      // Pintle hook in the lower hull's tail, under the upper hull's overhang.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.05, z: 3.05 } },
      towPoints: [
        // Front low in the nose's face; rear in the tail, over the hook.
        { label: 'front', mount: { x: 0, y: 0.45, z: -3.6 } },
        { label: 'rear', mount: { x: 0, y: 0.5, z: 3.6 } },
        // Halfway up the hull's flanks, well clear of the belts' top run (0.35 m under the eyes).
        { label: 'left', mount: { x: -1.45, y: 0.6, z: -0.3 } },
        { label: 'right', mount: { x: 1.45, y: 0.6, z: -0.3 } },
      ],
      // Diesel behind the driver's cab, the gearbox ahead of it, by the driver's right.
      engine: {
        center: { x: 0, y: 0.3, z: -0.4 },
        size: { x: 1.0, y: 0.8, z: 1.1 },
        bay: { center: { x: 0, y: 0.35, z: -0.4 }, size: { x: 1.4, y: 1.0, z: 1.4 } },
      },
      // Floor stringers on the hull's bottom plate, under the torsion bars.
      frame: { bottom: -0.45, top: -0.41, front: -3.0, rear: 2.95 },
      // Heads in the nose's face, over the idlers; tails high in the rear corners, clear of the door.
      lamps: { head: { x: 1.0, y: 0.47, z: -3.6 }, tail: { x: 1.15, y: 0.85, z: 3.6 } },
      // On the roof over the troop compartment: the turret slews at about 50°/s, it follows the camera.
      swingRing: { y: 1.09, radius: 0.5, height: 0.08, z: 0.9, rate: 0.9, accel: 3, brake: 4, control: 'camera' },
      body: [
        // Lower hull between the tracks, 0.5 m over the ground; its ends within the drums' reach, so a steep bank
        // meets the belts first. The upper hull overhangs it at both ends.
        { halfExtents: { x: 0.85, y: 0.405, z: 3.05 }, center: { x: 0, y: -0.045, z: -0.05 } },
        // Glacis ahead of it, round the transfer box between the sprockets; high off the ground, or it digs into
        // a bank before the belts climb it.
        { halfExtents: { x: 0.85, y: 0.29, z: 0.2 }, center: { x: 0, y: 0.07, z: -3.3 } },
        // Nose, low ahead of the cab, full width over the tracks, 10 cm clear of their top run.
        { halfExtents: { x: 1.45, y: 0.145, z: 0.675 }, center: { x: 0, y: 0.505, z: -2.925 } },
        // Upper hull over the tracks, from the cab to the tail: 2 m over the ground, 10 cm clear of their top run.
        { halfExtents: { x: 1.45, y: 0.345, z: 2.925 }, center: { x: 0, y: 0.705, z: 0.675 } },
        // Turret, on the ring.
        { halfExtents: { x: 0.6, y: 0.2, z: 0.65 }, center: { x: 0, y: 1.33, z: 0.9 } },
        // Its weapon, out of the turret's front face.
        { halfExtents: { x: 0.05, y: 0.05, z: 0.55 }, center: { x: 0, y: 1.38, z: -0.3 } },
      ],
      // Driver ahead on the left, low in the cab.
      cockpit: {
        hip: { x: -0.6, y: 0.15, z: -1.7 },
        recline: 0.2,
        heel: { y: -0.2, z: -2.2 },
        wheel: { center: { x: -0.6, y: 0.5, z: -2.05 }, radius: 0.18, tilt: 0.8, ratio: 16 },
      },
      // Troop compartment, behind the engine.
      cargo: { center: { x: 0, y: 0.65, z: 1.9 }, halfExtents: { x: 1.2, y: 0.35, z: 1.5 }, maxMass: 3500, maxVolume: 8 },
      wheelBase: 4.3,
      // Six big road wheels a side, 0.86 m apart, on trailing arms.
      axles: [-2.3, -1.44, -0.58, 0.28, 1.14, 2.0].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.4,
      wheelRadius: 0.36,
      wheelWidth: 0.55,
      // The arms' pivots, inboard of the road wheels.
      springSpacing: 0.85,
      mountHeight: -0.32,
      // High drums: the belts' top run 1.15 m over the ground, under the hull's flanks. Sprockets ahead, by the
      // gearbox; idlers behind.
      sprocket: { y: -0.1, z: -3.3, radius: 0.3 },
      idler: { y: -0.13, z: 2.95, radius: 0.33 },
      // 45 cm arms trailing 29° down; dampers on the first two stations and the last, like a tank's.
      suspension: { kind: 'torsion', armLength: 0.45, armAngle: 0.5, damped: [0, 1, 5] },
      fuel: {
        capacity: 400,
        idleFlow: 4,
        fullFlow: 80,
        fillRate: 100,
        // Low in the hull under the troops' floor: over the torsion bars and the stringers, between the dampers'
        // brackets, behind the engine bay.
        tanks: [{ shape: 'box', center: { x: 0, y: -0.12, z: 1.05 }, size: { x: 0.84, y: 0.36, z: 1.4 } }],
        filler: { x: -1.45, y: 0.55, z: 1.05 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // Long soft travel for speed: static sag ≈ 9.81 / (12 · stiffness), about 7 cm.
      stiffness: 12,
      compression: 1.6,
      relaxation: 2.2,
      restLength: 0.32,
      maxTravel: 0.2,
      antiRoll: 0,
      rollCenter: 0.3,
      frictionSlip: 1,
      maxSpeed: 12.5,
      lowRangeRatio: 1,
      // Reverse: about 1st gear's pull, up to 13 km/h.
      reverseRatio: 1,
      reverseSpeed: 3.6,
    },
  },
  crawler: {
    category: 'truck',
    use: 'work',
    spec: {
      kind: 'tracked',
      name: 'Track loader',
      // A track loader's chassis (Cat 963 proportions) without its arms and bucket: 5.3 m long, 2.6 m wide,
      // 3.35 m tall; no bodywork over the tracks, the hull between them; the cab just behind the middle, the
      // engine under the hood behind it as a counterweight. Steel tracks on rigid frames. Ground at rest about
      // 1 m under the chassis origin.
      // About 19.5 t in working order, less some 4 t of lift arms, linkage and bucket.
      mass: 15500,
      damageCapacity: 3200,
      driveline: { allWheelDrive: false, diffLock: false },
      gearbox: { ratios: [1], idleRpm: 700, peakRpm: 1800, maxRpm: 2100, lowRange: true, converterRatio: 1 },
      // 180 kW diesel, about 160 kW at the sprockets; 10 km/h, 5 km/h with twice the pull in low range.
      transmission: { kind: 'hydrostatic', power: 160000, maxForce: 170000, maxSpeed: 2.8, lowRangeRatio: 2 },
      centerOfMass: { x: 0, y: 0, z: 0.25 },
      // Drawbar under the engine's counterweight, its back plate on the hull's rear face.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.3, z: 3.14 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.2, z: -2.41 } },
        { label: 'rear', mount: { x: 0, y: -0.1, z: 3.09 } },
        { label: 'left', mount: { x: -0.81, y: 0.25, z: 0 } },
        { label: 'right', mount: { x: 0.81, y: 0.25, z: 0 } },
      ],
      // Diesel low in the rear hood, over the sprockets, the radiator behind it; its tandem pump on its front.
      engine: {
        center: { x: 0, y: 0.55, z: 2.05 },
        size: { x: 0.9, y: 0.9, z: 1.0 },
        bay: { center: { x: 0, y: 0.65, z: 2.05 }, size: { x: 1.2, y: 1.2, z: 1.1 } },
      },
      frame: { bottom: -0.4, top: 0, front: -2.2, rear: 2.9 },
      // Work lamps on the cab roof's front corners; tail lamps on the rear hood's corners.
      lamps: { head: { x: 0.52, y: 2.2, z: -0.42 }, tail: { x: 0.46, y: 1.1, z: 3.0 } },
      // On the cab roof's rear edge, clear of the roof's work lamps.
      beacons: [{ x: 0, y: 2.35, z: 1.3 }],
      body: [
        // Hull between the tracks, from the nose ahead of the idlers to the rear end 0.8 m past the sprockets.
        { halfExtents: { x: 0.7, y: 0.425, z: 2.66 }, center: { x: 0, y: 0.025, z: 0.34 } },
        // Front cowl over the hull, ahead of the cab (the loader towers' base, no arms).
        { halfExtents: { x: 0.7, y: 0.2, z: 0.6 }, center: { x: 0, y: 0.65, z: -1.0 } },
        // Cab, just behind the middle, as wide as the hull.
        { halfExtents: { x: 0.72, y: 0.95, z: 0.94 }, center: { x: 0, y: 1.4, z: 0.54 } },
        // Engine hood behind the cab, down to the rear end.
        { halfExtents: { x: 0.64, y: 0.425, z: 0.76 }, center: { x: 0, y: 0.875, z: 2.24 } },
      ],
      // Upright seat left of the cab's middle, the controls ahead.
      cockpit: {
        hip: { x: -0.35, y: 0.95, z: 0.5 },
        recline: 0.2,
        heel: { y: 0.5, z: -0.05 },
        wheel: { center: { x: -0.35, y: 1.3, z: 0.08 }, radius: 0.17, tilt: 0.8, ratio: 18 },
      },
      wheelBase: 2.52,
      // Seven track rollers a side, 0.42 m apart, on each rigid track frame.
      axles: [-1.26, -0.84, -0.42, 0, 0.42, 0.84, 1.26].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.0,
      wheelRadius: 0.2,
      wheelWidth: 0.6,
      springSpacing: 0.62,
      mountHeight: -0.55,
      sprocket: { y: -0.45, z: 1.75, radius: 0.42 },
      idler: { y: -0.41, z: -1.75, radius: 0.38 },
      // Frames hinged at the sprockets, ±2° on the equalizer bar: ±12 cm at the idlers, as on track loaders.
      suspension: { kind: 'rigid', pivotZ: 1.75, maxAngle: 0.035 },
      fuel: {
        capacity: 400,
        idleFlow: 3,
        fullFlow: 50,
        fillRate: 100,
        // At the front of the chassis, just under the cab's floor.
        tanks: [{ shape: 'box', center: { x: 0, y: 0.2, z: 0.05 }, size: { x: 1.2, y: 0.4, z: 0.84 } }],
        filler: { x: -0.72, y: 0.3, z: 0.4 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // No springs: the pads and the frames give about 7 mm under the static load (9.81 / (14 · 100)).
      // The travel only bounds the frames' swing on the equalizer bar.
      stiffness: 100,
      compression: 3,
      relaxation: 3.5,
      restLength: 0.25,
      maxTravel: 0.4,
      antiRoll: 0,
      rollCenter: 0.2,
      frictionSlip: 1,
      maxSpeed: 2.8,
      lowRangeRatio: 2,
    },
  },
  excavator: {
    category: 'truck',
    use: 'work',
    spec: {
      kind: 'tracked',
      name: 'Medium excavator',
      // A 20 t class excavator (Cat 320 proportions) without its boom, arm and bucket, about 17 t left:
      // 4.4 m long tracks on a 2.38 m gauge, 3 m wide, 3 m tall. The track frames are welded to the car body
      // between them; the slewing ring on top carries the house: cab ahead on the left, tanks and storage
      // box ahead on the right, the engine across the back and the counterweight behind it. Ground at rest
      // about 1 m under the chassis origin.
      mass: 17000,
      damageCapacity: 3000,
      driveline: { allWheelDrive: false, diffLock: false },
      gearbox: { ratios: [1], idleRpm: 900, peakRpm: 1800, maxRpm: 2000, lowRange: true, converterRatio: 1 },
      // 120 kW diesel, about 100 kW at the travel motors; 5.6 km/h, 3.3 km/h with more pull in low range.
      transmission: { kind: 'hydrostatic', power: 100000, maxForce: 180000, maxSpeed: 1.55, lowRangeRatio: 1.7 },
      // Low and toward the counterweight.
      centerOfMass: { x: 0, y: 0.1, z: 0.35 },
      // No hitch: an excavator tows nothing. Recovery points on the house deck's edges and the counterweight.
      towPoints: [
        { label: 'front', mount: { x: 0, y: 0.25, z: -1.19 } },
        { label: 'rear', mount: { x: 0, y: 0.3, z: 2.94 } },
        { label: 'left', mount: { x: -1.36, y: 0.25, z: 0.3 } },
        { label: 'right', mount: { x: 1.36, y: 0.25, z: 0.3 } },
      ],
      // Diesel across the back of the house, its tandem pump toward the slewing ring's middle.
      engine: {
        center: { x: 0, y: 0.85, z: 1.35 },
        size: { x: 1.4, y: 0.8, z: 0.8 },
        bay: { center: { x: 0, y: 0.9, z: 1.3 }, size: { x: 2.4, y: 1.0, z: 1.4 } },
      },
      frame: { bottom: -0.45, top: -0.07, front: -1.8, rear: 1.8 },
      // Ahead in the deck's edge; behind, in the counterweight; both well in from the corners.
      lamps: { head: { x: 0.95, y: 0.25, z: -1.12 }, tail: { x: 0.95, y: 1.1, z: 2.87 } },
      // On the cab roof, at its rear edge (it swings with the house).
      beacons: [{ x: -0.77, y: 2.0, z: 0.4 }],
      // On the car body, under the house deck. Swings at 6 rpm, about 1 s to get there; let go at full swing,
      // it stops within about 7°.
      swingRing: { y: 0.015, radius: 0.6, height: 0.17, rate: 0.65, accel: 0.65, brake: 1.8 },
      body: [
        // Car body between the track frames, under the slewing ring.
        { halfExtents: { x: 0.85, y: 0.19, z: 0.9 }, center: { x: 0, y: -0.26, z: 0 } },
        // The house's deck, 1.1 m above the ground, narrower than the tracks.
        { halfExtents: { x: 1.27, y: 0.15, z: 1.55 }, center: { x: 0, y: 0.25, z: 0.45 } },
        // Engine hood, across the back.
        { halfExtents: { x: 1.27, y: 0.5, z: 0.7 }, center: { x: 0, y: 0.9, z: 1.3 } },
        // Counterweight, behind it, from the deck up to the hood's top.
        { halfExtents: { x: 1.27, y: 0.65, z: 0.425 }, center: { x: 0, y: 0.75, z: 2.425 } },
        // Cab, ahead on the left.
        { halfExtents: { x: 0.5, y: 0.8, z: 0.78 }, center: { x: -0.77, y: 1.2, z: -0.22 } },
        // Fuel and hydraulic tanks, on the right ahead of the hood.
        { halfExtents: { x: 0.4, y: 0.5, z: 0.4 }, center: { x: 0.87, y: 0.9, z: 0.2 } },
        // Storage box, ahead on the right.
        { halfExtents: { x: 0.4, y: 0.225, z: 0.45 }, center: { x: 0.87, y: 0.625, z: -0.65 } },
      ],
      // Seat in the middle of the cab, the travel levers ahead.
      cockpit: {
        hip: { x: -0.77, y: 0.9, z: -0.2 },
        recline: 0.2,
        heel: { y: 0.45, z: -0.7 },
        wheel: { center: { x: -0.77, y: 1.25, z: -0.6 }, radius: 0.17, tilt: 0.8, ratio: 18 },
      },
      wheelBase: 2.7,
      // Seven track rollers a side, 0.45 m apart, on frames welded to the car body; 3.66 m between the
      // idler's and the sprocket's axles.
      axles: [-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35].map((z) => ({ z, steer: 0, driven: true })),
      track: 2.38,
      wheelRadius: 0.2,
      wheelWidth: 0.6,
      springSpacing: 0.62,
      mountHeight: -0.55,
      // Sprockets at the back, under the counterweight; idlers ahead.
      sprocket: { y: -0.45, z: 1.83, radius: 0.38 },
      idler: { y: -0.42, z: -1.83, radius: 0.35 },
      // Welded frames: no swing at all.
      suspension: { kind: 'rigid', pivotZ: 1.83, maxAngle: 0 },
      fuel: {
        capacity: 400,
        idleFlow: 3,
        fullFlow: 40,
        fillRate: 100,
        tanks: [{ shape: 'box', center: { x: 0.87, y: 0.9, z: 0.22 }, size: { x: 0.75, y: 0.9, z: 0.65 } }],
        filler: { x: 0.87, y: 1.4, z: 0.35 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // No springs: only the pads and rollers give, as on the crawler.
      stiffness: 100,
      compression: 3,
      relaxation: 3.5,
      restLength: 0.25,
      maxTravel: 0.4,
      antiRoll: 0,
      rollCenter: 0.2,
      frictionSlip: 1,
      maxSpeed: 1.55,
      lowRangeRatio: 1.7,
    },
  },
  loader: {
    category: 'truck',
    use: 'work',
    spec: {
      kind: 'independent',
      name: 'Wheel loader',
      // A 13 t class articulated wheel loader (Cat 930G proportions) without its lift arms, linkage and bucket:
      // 5.5 m long, 2.45 m wide over the tires, 3.2 m to the cab roof; 20.5R25 tires (1.6 m) on a 2.9 m wheelbase.
      // The front frame (axle, loader towers) hinges on the rear one (cab, engine, counterweight, rear axle)
      // halfway between the axles, so both axles run in the same track. Ground at rest about 0.8 m under the
      // chassis origin, the hubs at its height.
      // About 13 t in working order, less some 2.5 t of arms, linkage and bucket.
      mass: 10500,
      damageCapacity: 3000,
      // Rear axle driven alone in 2WD; all-wheel drive engaged from the factory, as on every loader. Locking
      // differentials front and rear.
      driveline: { allWheelDrive: true, diffLock: true, allWheelDriveAtStart: true },
      // 112 kW diesel six, a torque converter and a four-speed powershift: about 7, 12.5, 22 and 37 km/h.
      gearbox: { ratios: [5.3, 2.95, 1.68, 1], idleRpm: 800, peakRpm: 1400, maxRpm: 2200, lowRange: true, converterRatio: 2.5 },
      // About 1 m off the ground, well behind the hinge: without its arms and bucket, the counterweight puts
      // two thirds of the weight on the rear axle.
      centerOfMass: { x: 0, y: 0.2, z: 0.45 },
      articulation: {
        pivotZ: 0,
        // The front tires squash about 2.5 cm at rest; their carcass soaks up the hits (damping ratio ≈ 0.8). Up to
        // 15 cm, then the frame takes it (the bump stop, which never springs back).
        frontTire: { stiffness: 100, damping: 8, squash: 0.15 },
        // Frame, towers, axle and wheels: about 3.2 t, centered just behind the front axle.
        front: { mass: 3200, center: { x: 0, y: -0.05, z: -1.25 } },
        // Either side of the hinge, the barrel on the rear frame, the rod on the front frame: one ram pushes
        // while the other pulls.
        ram: { base: { x: -0.45, y: 0.1, z: 0.75 }, rod: { x: -0.45, y: 0.1, z: -0.35 }, radius: 0.06 },
      },
      // Drawbar pin in the counterweight; recovery points on the front frame's nose (it swings with it) and on
      // the counterweight. None on the sides.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.05, z: 3.18 } },
      towPoints: [
        { label: 'front', mount: { x: 0, y: 0, z: -2.37 } },
        { label: 'rear', mount: { x: 0, y: 0.35, z: 3.17 } },
      ],
      // Diesel six lengthwise under the rear hood, ahead of the counterweight, over the rear axle's differential.
      engine: {
        center: { x: 0, y: 0.75, z: 1.95 },
        size: { x: 0.8, y: 0.9, z: 1.15 },
        bay: { center: { x: 0, y: 0.92, z: 1.95 }, size: { x: 1.25, y: 1.2, z: 1.65 } },
      },
      // Work lamps on the cab's front face, under the roof's corners; tail lamps on the counterweight's rear face,
      // at its top corners.
      lamps: { head: { x: 0.6, y: 2.22, z: -0.18 }, tail: { x: 0.82, y: 0.42, z: 3.19 } },
      // On the cab roof's rear edge, clear of the roof's work lamps.
      beacons: [{ x: 0, y: 2.38, z: 0.95 }],
      body: [
        // Rear frame, from behind the hinge to the counterweight.
        { halfExtents: { x: 0.6, y: 0.3, z: 1.3 }, center: { x: 0, y: 0, z: 1.5 } },
        // Platform under the cab, over the rear frame.
        { halfExtents: { x: 0.75, y: 0.3, z: 0.5 }, center: { x: 0, y: 0.6, z: 0.55 } },
        // Cab, its floor 1.7 m up, its front over the hinge.
        { halfExtents: { x: 0.75, y: 0.74, z: 0.65 }, center: { x: 0, y: 1.64, z: 0.5 } },
        // Engine hood behind the cab.
        { halfExtents: { x: 0.65, y: 0.62, z: 0.85 }, center: { x: 0, y: 0.92, z: 1.95 } },
        // Counterweight across the back, as wide as the rear fenders.
        { halfExtents: { x: 1.0, y: 0.32, z: 0.18 }, center: { x: 0, y: 0.22, z: 2.98 } },
        // Front frame, from the hinge to its nose ahead of the front axle (swings).
        { halfExtents: { x: 0.5, y: 0.3, z: 1.05 }, center: { x: 0, y: 0, z: -1.3 } },
        // Loader towers on the front frame, where the lift arms would pivot (swing).
        { halfExtents: { x: 0.45, y: 0.5, z: 0.275 }, center: { x: 0, y: 0.85, z: -0.575 } },
      ],
      // Upright seat in the middle of the cab, the steering column ahead.
      cockpit: {
        hip: { x: 0, y: 1.32, z: 0.6 },
        recline: 0.2,
        heel: { y: 0.92, z: 0.05 },
        wheel: { center: { x: 0, y: 1.72, z: 0.12 }, radius: 0.19, tilt: 0.75, ratio: 16 },
      },
      wheelBase: 2.9,
      // Rigid axles: the front one bolted to the front frame (it steers with it), the rear one on coil springs.
      axles: [
        { z: -1.45, steer: 1, driven: false },
        { z: 1.45, steer: 0, driven: true },
      ],
      track: 1.93,
      wheelRadius: 0.8,
      wheelWidth: 0.52,
      // The rear coil springs, on the rear frame's sides.
      springSpacing: 0.6,
      // Rear spring tops, on the rear frame; the hubs at the chassis origin's height at rest.
      mountHeight: 0.3,
      fuel: {
        capacity: 230,
        idleFlow: 2,
        fullFlow: 30,
        fillRate: 60,
        // In the rear frame, ahead of the counterweight; the filler on the hood's left flank.
        tanks: [{ shape: 'box', center: { x: 0, y: -0.05, z: 2.5 }, size: { x: 1.1, y: 0.45, z: 0.5 } }],
        filler: { x: -0.65, y: 0.6, z: 2.45 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // Rear coil springs: about 7 cm of sag at rest, damping ratio ≈ 0.45 / 0.65; ±20 cm of travel.
      stiffness: 35,
      compression: 2.6,
      relaxation: 3.8,
      restLength: 0.37,
      maxTravel: 0.2,
      // No bar: the beam's springs and the front tires hold the roll.
      antiRoll: 0,
      rollCenter: 0.6,
      frictionSlip: 1,
      sideFriction: 1,
      // 30 kN in 1st, 75 kN at stall through the converter (0.7 g): enough to spin the rear tires in 2WD.
      engineForce: 7500,
      maxSpeed: 10.3,
      reverseRatio: 0.9,
      reverseSpeed: 6.7,
      lowRangeRatio: 2,
      brake: 220,
      handbrake: 500,
      coastBrake: 25,
      // ±40° at the hinge, in about 2 s lock to lock; a little less at speed.
      maxSteer: 0.7,
      highSpeedSteer: 0.45,
      steerFadeSpeed: 10,
      steerRate: 0.7,
    },
  },
  military: {
    category: 'truck',
    use: 'military',
    spec: {
      kind: 'solidAxle',
      name: 'Military 10x10',
      // Pintle hook on the hull's tail, about 0.9 m up.
      hitch: { kind: 'hook', mount: { x: 0, y: -0.2, z: 5.42 } },
      // Recovery winch in the nose of the hull.
      winches: [{ label: 'front', mount: { x: 0, y: 0.4, z: -5.35 } }],
      // Tow eyes on the hull's lower edge (about 1 m up), front one under the winch; side ones in the gap between the axle groups.
      towPoints: [
        { label: 'front', mount: { x: 0, y: -0.12, z: -5.27 } },
        // Under the pintle hook.
        { label: 'rear', mount: { x: 0, y: -0.42, z: 5.27 } },
        { label: 'left', mount: { x: -1.28, y: -0.1, z: -0.75 } },
        { label: 'right', mount: { x: 1.28, y: -0.1, z: -0.75 } },
      ],
      driveline: FULL_DRIVELINE,
      mass: 16000,
      damageCapacity: 2000,
      // Close steps: the gearbox skips gears when the revs allow it. Heavy-duty converter: less
      // multiplication, so a 20° slope still needs low range.
      gearbox: { ratios: [5.16, 4.63, 4.16, 3.72, 3.34, 3, 2.5, 2.08, 1.73, 1.44, 1.2, 1], idleRpm: 600, peakRpm: 1800, maxRpm: 2400, lowRange: true, converterRatio: 1.7 },
      centerOfMass: { x: 0, y: 0.2, z: 0.3 },
      // About 15 L diesel under the cab, the first axle under its shallow sump, high enough for the gearbox
      // to clear the second: a deep drop transfer case brings the drive back down to the axles.
      engine: {
        center: { x: 0, y: 0.35, z: -3.6 },
        size: { x: 1.0, y: 1.15, z: 1.55 },
        bay: { center: { x: 0, y: 0.375, z: -3.85 }, size: { x: 1.3, y: 1.65, z: 2.3 } },
        transferDrop: 0.53,
      },
      frame: { bottom: -0.15, top: 0 },
      body: [
        // Armored lower hull, bumper to tail.
        { halfExtents: { x: 1.25, y: 0.45, z: 5.3 }, center: { x: 0, y: 0.45, z: 0 } },
        // Cab over the two front axles.
        { halfExtents: { x: 1.2, y: 0.65, z: 1.1 }, center: { x: 0, y: 1.55, z: -4.1 } },
        // Mission module.
        { halfExtents: { x: 1.25, y: 0.8, z: 3.3 }, center: { x: 0, y: 1.7, z: 1.6 } },
      ],
      // Armored cab: floor sunk into the hull, 1.85 m up, beside the engine tunnel, so the upright seat's
      // head clears the low roof.
      cockpit: {
        hip: { x: -0.76, y: 1.18, z: -4.25 },
        recline: 0.17,
        heel: { y: 0.75, z: -4.75 },
        wheel: { center: { x: -0.76, y: 1.57, z: -4.65 }, radius: 0.225, tilt: 0.9, ratio: 22 },
      },
      // Inside the mission module.
      cargo: { center: { x: 0, y: 1.7, z: 1.6 }, halfExtents: { x: 1.15, y: 0.7, z: 3.1 }, maxMass: 10000, maxVolume: 14 },
      // Front axle to the middle axle of the rear group.
      wheelBase: 6.5,
      // Two steered axles up front (the second turns less, from the Ackermann geometry), three
      // behind: the rear three driven, all ten with all-wheel drive. With rear steering engaged
      // the three rear axles counter-steer, the rearmost the most.
      axles: [
        { z: -4.0, steer: 1, driven: false },
        { z: -2.4, steer: 1, driven: false },
        { z: 0.9, steer: 0, driven: true, rearSteer: true },
        { z: 2.5, steer: 0, driven: true, rearSteer: true },
        { z: 4.1, steer: 0, driven: true, rearSteer: true },
      ],
      // Just ahead of the first rear axle: about 30 % tighter turns, the rearmost axle near 23°.
      rearSteerCenter: 0.5,
      track: 2.25,
      wheelRadius: 0.68,
      wheelWidth: 0.5,
      axleMass: 1100,
      springSpacing: 0.85,
      springTopY: 0.12,
      seatY: 0.12,
      housingHalfExtents: { x: 0.75, y: 0.12, z: 0.12 },
      diffRadius: 0.24,
      // Same tire frequency as the other solid axles, for the axle mass.
      tireStiffness: 650000,
      tireDamping: 6500,
      // Two 340 L saddle tanks, one per side in the gap behind the steered axles, joined by a
      // crossover pipe: one filler, on the left. Diesel.
      fuel: {
        capacity: 600,
        idleFlow: 4,
        fullFlow: 130,
        fillRate: 150,
        tanks: [
          { shape: 'cylinder', center: { x: -0.95, y: 0.1, z: -0.75 }, size: { x: 0.6, y: 0.6, z: 1.2 } },
          { shape: 'cylinder', center: { x: 0.95, y: 0.1, z: -0.75 }, size: { x: 0.6, y: 0.6, z: 1.2 } },
        ],
        filler: { x: -1.25, y: 0.4, z: -1.0 },
      },
    },
    tuning: {
      ...SHARED_DRIVE,
      // Ten springs share the load: static sag ≈ 9.81 / (10 · stiffness).
      stiffness: 7,
      compression: 1.6,
      relaxation: 2.2,
      restLength: 0.6,
      maxTravel: 0.32,
      antiRoll: 25,
      rollCenter: 0.65,
      // Per wheel with all ten driven (six share it in 2WD), for about 21.5 t.
      engineForce: 3900,
      maxSpeed: 25,
      reverseSpeed: 6.9,
      steerFadeSpeed: 16,
      brake: 530,
      handbrake: 1300,
      coastBrake: 35,
      maxSteer: 0.5,
      steerRate: 1.2,
    },
  },
  // Drawn vehicles (prod): instances of the test ones above.
  pickup: { ...SOLID_AXLE_4X4, tier: 'prod', base: 'solidAxle', spec: { ...SOLID_AXLE_4X4.spec, ...PICKUP_LOOKS, name: 'Pickup' } },
}

const isTracked = (id: VehicleId): boolean => VEHICLES[id].spec.kind === 'tracked'

/** Wheeled vehicles first, then the tracked ones: the order Tab cycles through and the spawn parks in. */
export const VEHICLE_IDS = [
  ...(Object.keys(VEHICLES) as VehicleId[]).filter((id) => !isTracked(id)),
  ...(Object.keys(VEHICLES) as VehicleId[]).filter(isTracked),
]

export const tierOf = (id: VehicleId): VehicleTier => VEHICLES[id].tier ?? 'dev'
/** Test vehicles, then drawn ones; each in spawn order. */
export const DEV_IDS = VEHICLE_IDS.filter((id) => tierOf(id) === 'dev')
export const PROD_IDS = VEHICLE_IDS.filter((id) => tierOf(id) === 'prod')
/** The drawn vehicle made from a test one, if any. */
export const prodOf = (id: VehicleId): VehicleId | undefined => PROD_IDS.find((p) => VEHICLES[p].base === id)

/** Order: axle by axle from the front, left wheel then right. */
export const buildWheelSpecs = (spec: VehicleSpec): WheelSpec[] => {
  const halfTrack = spec.track / 2
  return spec.axles.flatMap((a, axle) =>
    ([-1, 1] as const).map((side) => ({
      mount:
        spec.kind !== 'solidAxle'
          ? { x: side * halfTrack, y: spec.mountHeight, z: a.z }
          : { x: side * halfTrack, y: 0, z: 0 },
      front: axle === 0,
      side,
      steer: a.steer,
      driven: a.driven,
      axle,
    })),
  )
}

/** Axis-aligned bounds of the body volumes, in chassis space. */
export const bodyBounds = (spec: VehicleSpec): { min: Vec3; max: Vec3 } => {
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const { halfExtents: h, center: c } of spec.body) {
    for (const k of ['x', 'y', 'z'] as const) {
      min[k] = Math.min(min[k], c[k] - h[k])
      max[k] = Math.max(max[k], c[k] + h[k])
    }
  }
  return { min, max }
}

/** Principal inertia of a uniform box the size of the body. */
export const boxInertia = (spec: VehicleSpec): Vec3 => {
  const { min, max } = bodyBounds(spec)
  const w = max.x - min.x
  const h = max.y - min.y
  const l = max.z - min.z
  const k = spec.mass / 12
  return { x: k * (h * h + l * l), y: k * (w * w + l * l), z: k * (w * w + h * h) }
}

/** Total vehicle mass, unsprung parts included. */
export const totalMass = (spec: VehicleSpec): number =>
  spec.kind === 'solidAxle' ? spec.mass + spec.axles.length * spec.axleMass : spec.mass

/** Axle center in chassis space with the spring at rest length (no load). */
export const axleRestOffset = (spec: SolidAxleSpec, tuning: VehicleTuning, axle: number): Vec3 => ({
  x: 0,
  y: spec.springTopY - tuning.restLength - spec.seatY,
  z: spec.axles[axle]!.z,
})
