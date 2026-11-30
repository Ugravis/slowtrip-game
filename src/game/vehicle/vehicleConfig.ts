import type { Vec3 } from '@/game/core/math'
import type { GearboxSpec } from './gearbox'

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
}

/** Independent suspension: one Rapier ray per wheel, each with its own spring. */
export interface IndependentSpec extends VehicleSpecBase {
  kind: 'independent'
  /**
   * Height of the coil-over top mounts in chassis space. The wheel carrier slides straight
   * down from there (parallel arms, motion ratio 1): spring length = hub drop below the mount.
   */
  mountHeight: number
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
  /** Tire vertical stiffness (N/m) and damping (N·s/m). */
  tireStiffness: number
  tireDamping: number
}

export type VehicleSpec = IndependentSpec | SolidAxleSpec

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
  halfExtents: Vec3
  center: Vec3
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
  /** Spring stiffness per unit of chassis mass (1/s²). Static sag ≈ 9.81 / (4 · stiffness). */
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
  /** Reverse gear: force relative to 1st gear, top speed relative to `maxSpeed`. */
  reverseRatio: number
  /** Low range reduction: force × ratio, top speed ÷ ratio. */
  lowRangeRatio: number
  /** Brake impulse caps per wheel and per physics step. */
  brake: number
  handbrake: number
  /** Light drag applied when coasting (engine braking). */
  coastBrake: number
  /** Max lead-axle angle at standstill, in radians (centerline: the inner wheel turns a little more). */
  maxSteer: number
  /** Max angle multiplier at full speed. */
  highSpeedSteer: number
  /** Steering speed, in radians per second. */
  steerRate: number
}

export type VehicleId = 'independent' | 'solidAxle' | 'truck' | 'military'

const SHARED_BODY = {
  centerOfMass: { x: 0, y: 0.05, z: 0 },
  body: [
    // Lower body: hood, doors and bed sides.
    { halfExtents: { x: 0.95, y: 0.35, z: 2.45 }, center: { x: 0, y: 0.35, z: 0 } },
    // Cab.
    { halfExtents: { x: 0.89, y: 0.35, z: 0.875 }, center: { x: 0, y: 1.05, z: 0.05 } },
  ],
  wheelBase: 2.9,
  // Rear-wheel drive; the front axle joins with all-wheel drive.
  axles: [
    { z: -1.45, steer: 1, driven: false },
    { z: 1.45, steer: 0, driven: true },
  ],
  track: 1.75,
  wheelRadius: 0.46,
  wheelWidth: 0.34,
}

const SHARED_DRIVE = {
  frictionSlip: 1.3,
  sideFriction: 1,
  // 6400 N in all: 3200 per rear wheel in 2WD.
  engineForce: 1600,
  maxSpeed: 22,
  reverseRatio: 0.6,
  lowRangeRatio: 2.6,
  brake: 60,
  handbrake: 140,
  coastBrake: 4,
  maxSteer: 0.6,
  highSpeedSteer: 0.35,
  steerRate: 1.8,
}

export interface VehicleDefinition {
  spec: VehicleSpec
  tuning: VehicleTuning
}

export const VEHICLES: Record<VehicleId, VehicleDefinition> = {
  independent: {
    spec: {
      ...SHARED_BODY,
      kind: 'independent',
      name: 'Independent 4x4',
      mass: 1800,
      gearbox: { ratios: [2.9, 2.2, 1.7, 1.35, 1.12, 1], idleRpm: 800, peakRpm: 4200, maxRpm: 5500, lowRange: true, converterRatio: 2 },
      // Engine and gearbox sit low between the arms, under the frame rails.
      centerOfMass: { x: 0, y: -0.05, z: 0 },
      mountHeight: 0,
      springSpacing: 0.55,
    },
    tuning: {
      ...SHARED_DRIVE,
      stiffness: 22,
      compression: 1.6,
      relaxation: 2.2,
      restLength: 0.5,
      maxTravel: 0.28,
      // Light sway bars and a raised roll center: it leans like the solid axle but no longer rolls
      // over in fast turns. Stiffer bars flatten the body without adding rollover margin.
      antiRoll: 15,
      rollCenter: 0.25,
    },
  },
  solidAxle: {
    spec: {
      ...SHARED_BODY,
      kind: 'solidAxle',
      name: 'Solid axle 4x4',
      mass: 1600,
      gearbox: { ratios: [2.9, 2.2, 1.7, 1.35, 1.12, 1], idleRpm: 800, peakRpm: 4200, maxRpm: 5500, lowRange: true, converterRatio: 2 },
      axleMass: 200,
      springSpacing: 0.62,
      springTopY: 0.1,
      seatY: 0.08,
      housingHalfExtents: { x: 0.575, y: 0.08, z: 0.08 },
      diffRadius: 0.17,
      tireStiffness: 120000,
      tireDamping: 2500,
    },
    // Softer and longer travel: solid axles are about articulation.
    tuning: {
      ...SHARED_DRIVE,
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
  },
  truck: {
    spec: {
      kind: 'solidAxle',
      name: 'Truck 6x6',
      mass: 5200,
      // Diesel: narrow rev band, so more, closer gears.
      gearbox: { ratios: [3.2, 2.65, 2.2, 1.85, 1.55, 1.3, 1.13, 1], idleRpm: 650, peakRpm: 1900, maxRpm: 2600, lowRange: true, converterRatio: 1.9 },
      centerOfMass: { x: 0, y: 0.15, z: 0.2 },
      body: [
        // Frame rails and lower body, bumper to tail.
        { halfExtents: { x: 1.1, y: 0.3, z: 3.6 }, center: { x: 0, y: 0.3, z: -0.1 } },
        // Cab, ahead of the bed.
        { halfExtents: { x: 1.05, y: 0.55, z: 0.9 }, center: { x: 0, y: 1.15, z: -2.6 } },
        // Cargo box.
        { halfExtents: { x: 1.15, y: 0.6, z: 2.1 }, center: { x: 0, y: 1.2, z: 1.3 } },
      ],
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
      tireDamping: 8000,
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
      maxSpeed: 18,
      brake: 180,
      handbrake: 450,
      coastBrake: 12,
      maxSteer: 0.55,
      steerRate: 1.4,
    },
  },
  military: {
    spec: {
      kind: 'solidAxle',
      name: 'Military 10x10',
      mass: 16000,
      // Close steps: the gearbox skips gears when the revs allow it. Heavy-duty converter: less
      // multiplication, so a 20° slope still needs low range.
      gearbox: { ratios: [3.3, 2.96, 2.66, 2.38, 2.14, 1.92, 1.72, 1.54, 1.38, 1.24, 1.11, 1], idleRpm: 600, peakRpm: 1800, maxRpm: 2400, lowRange: true, converterRatio: 1.7 },
      centerOfMass: { x: 0, y: 0.2, z: 0.3 },
      body: [
        // Armored lower hull, bumper to tail.
        { halfExtents: { x: 1.25, y: 0.45, z: 5.3 }, center: { x: 0, y: 0.45, z: 0 } },
        // Cab over the two front axles.
        { halfExtents: { x: 1.2, y: 0.65, z: 1.1 }, center: { x: 0, y: 1.55, z: -4.1 } },
        // Mission module.
        { halfExtents: { x: 1.25, y: 0.8, z: 3.3 }, center: { x: 0, y: 1.7, z: 1.6 } },
      ],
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
      tireDamping: 13000,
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
      maxSpeed: 16,
      brake: 530,
      handbrake: 1300,
      coastBrake: 35,
      maxSteer: 0.5,
      steerRate: 1.2,
    },
  },
}

export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[]

/** Order: axle by axle from the front, left wheel then right. */
export const buildWheelSpecs = (spec: VehicleSpec): WheelSpec[] => {
  const halfTrack = spec.track / 2
  return spec.axles.flatMap((a, axle) =>
    ([-1, 1] as const).map((side) => ({
      mount:
        spec.kind === 'independent'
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
