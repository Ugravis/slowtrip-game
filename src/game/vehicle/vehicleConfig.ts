import type { Vec3 } from '@/game/core/math'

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
  /** Distance between front and rear axles, in meters. */
  wheelBase: number
  /** Distance between left and right wheel centers, in meters. */
  track: number
  wheelRadius: number
  wheelWidth: number
  /** Lateral distance of each coil-over from the center line, in meters. */
  springSpacing: number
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
  steered: boolean
  driven: boolean
  /** Axle index: 0 front, 1 rear. */
  axle: 0 | 1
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
   * Anti-roll bar stiffness per unit of chassis mass (N·m/rad per kg), solid axles only.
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
  /** Engine force per driven wheel, in newtons. */
  engineForce: number
  /** Speed where the engine force fades out, in m/s. */
  maxSpeed: number
  /** Reverse force relative to engineForce. */
  reverseRatio: number
  /** Brake impulse caps per wheel and per physics step. */
  brake: number
  handbrake: number
  /** Light drag applied when coasting (engine braking). */
  coastBrake: number
  /** Max front-wheel angle at standstill, in radians. */
  maxSteer: number
  /** Max angle multiplier at full speed. */
  highSpeedSteer: number
  /** Steering speed, in radians per second. */
  steerRate: number
}

export type VehicleId = 'independent' | 'solidAxle'

const SHARED_BODY = {
  centerOfMass: { x: 0, y: 0.05, z: 0 },
  body: [
    // Lower body: hood, doors and bed sides.
    { halfExtents: { x: 0.95, y: 0.35, z: 2.45 }, center: { x: 0, y: 0.35, z: 0 } },
    // Cab.
    { halfExtents: { x: 0.89, y: 0.35, z: 0.875 }, center: { x: 0, y: 1.05, z: 0.05 } },
  ],
  wheelBase: 2.9,
  track: 1.75,
  wheelRadius: 0.46,
  wheelWidth: 0.34,
}

const SHARED_DRIVE = {
  frictionSlip: 1.3,
  sideFriction: 1,
  engineForce: 3200,
  maxSpeed: 22,
  reverseRatio: 0.6,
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
  /** Spawn position relative to the map spawn point. */
  spawnOffset: { x: number; z: number }
}

export const VEHICLES: Record<VehicleId, VehicleDefinition> = {
  independent: {
    spec: { ...SHARED_BODY, kind: 'independent', name: 'Independent 4x4', mass: 1800, mountHeight: 0, springSpacing: 0.55 },
    tuning: {
      ...SHARED_DRIVE,
      stiffness: 22,
      compression: 1.6,
      relaxation: 2.2,
      restLength: 0.5,
      maxTravel: 0.28,
      // No anti-roll bar on this one: the field only acts on solid axles.
      antiRoll: 0,
      rollCenter: 0.15,
    },
    spawnOffset: { x: 5, z: 0 },
  },
  solidAxle: {
    spec: {
      ...SHARED_BODY,
      kind: 'solidAxle',
      name: 'Solid axle 4x4',
      mass: 1600,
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
    spawnOffset: { x: -5, z: 0 },
  },
}

export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[]

/** Order: front-left, front-right, rear-left, rear-right. Rear-wheel drive for now. */
export const buildWheelSpecs = (spec: VehicleSpec): WheelSpec[] => {
  const halfBase = spec.wheelBase / 2
  const halfTrack = spec.track / 2
  const wheels: WheelSpec[] = []
  for (const front of [true, false]) {
    for (const side of [-1, 1] as const) {
      const mount =
        spec.kind === 'independent'
          ? { x: side * halfTrack, y: spec.mountHeight, z: front ? -halfBase : halfBase }
          : { x: side * halfTrack, y: 0, z: 0 }
      wheels.push({ mount, front, side, steered: front, driven: !front, axle: front ? 0 : 1 })
    }
  }
  return wheels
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
  spec.kind === 'solidAxle' ? spec.mass + 2 * spec.axleMass : spec.mass

/** Axle center in chassis space with the spring at rest length (no load). */
export const axleRestOffset = (spec: SolidAxleSpec, tuning: VehicleTuning, axle: 0 | 1): Vec3 => ({
  x: 0,
  y: spec.springTopY - tuning.restLength - spec.seatY,
  z: axle === 0 ? -spec.wheelBase / 2 : spec.wheelBase / 2,
})
