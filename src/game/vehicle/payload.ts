import type { RigidBody } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { axleSpringScales, factorySpringScales } from './suspension'
import { boxInertia, type VehicleSpec } from './vehicleConfig'

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }

export interface MassProperties {
  mass: number
  centerOfMass: Vec3
  /** Principal inertia, in kg·m², about the center of mass along the chassis axes. */
  inertia: Vec3
}

/**
 * Sprung body plus a load of `mass` kg centered at `center` (chassis space), spread over a box of
 * `halfExtents`. Parallel-axis sums, diagonal only: the load sits on the center line, so the cross
 * terms stay small. With no load, the spec's own mass, center and box inertia.
 */
export const chassisMass = (spec: VehicleSpec, mass: number, center: Vec3, halfExtents: Vec3): MassProperties => {
  const box = boxInertia(spec)
  const m0 = spec.mass
  const c0 = spec.centerOfMass
  if (mass <= 0) return { mass: m0, centerOfMass: { ...c0 }, inertia: box }
  const total = m0 + mass
  const c = {
    x: (m0 * c0.x + mass * center.x) / total,
    y: (m0 * c0.y + mass * center.y) / total,
    z: (m0 * c0.z + mass * center.z) / total,
  }
  const d0 = { x: c0.x - c.x, y: c0.y - c.y, z: c0.z - c.z }
  const d1 = { x: center.x - c.x, y: center.y - c.y, z: center.z - c.z }
  const h = halfExtents
  const own = { x: (mass * (h.y * h.y + h.z * h.z)) / 3, y: (mass * (h.x * h.x + h.z * h.z)) / 3, z: (mass * (h.x * h.x + h.y * h.y)) / 3 }
  return {
    mass: total,
    centerOfMass: c,
    inertia: {
      x: box.x + own.x + m0 * (d0.y * d0.y + d0.z * d0.z) + mass * (d1.y * d1.y + d1.z * d1.z),
      y: box.y + own.y + m0 * (d0.x * d0.x + d0.z * d0.z) + mass * (d1.x * d1.x + d1.z * d1.z),
      z: box.z + own.z + m0 * (d0.x * d0.x + d0.y * d0.y) + mass * (d1.x * d1.x + d1.y * d1.y),
    },
  }
}

/**
 * What a coupled trailer puts on its towing vehicle: the static load at the hitch, in kg, at `point`
 * (chassis space), and the whole mass towed, in kg. `leveling` replaces the vehicle's own while the
 * load is on: an air-suspended truck takes back all of a fifth wheel's sag.
 */
export interface HitchLoad {
  load: number
  point: Vec3
  towed: number
  leveling: number
}

export const NO_HITCH_LOAD: HitchLoad = { load: 0, point: { x: 0, y: 0, z: 0 }, towed: 0, leveling: 0 }

/** `props` with `mass` kg more resting at `point`: what the springs carry (the body's own mass is unchanged). */
export const withPointLoad = (props: MassProperties, mass: number, point: Vec3): MassProperties => {
  if (mass <= 0) return props
  const total = props.mass + mass
  const c = props.centerOfMass
  return {
    mass: total,
    centerOfMass: {
      x: (props.mass * c.x + mass * point.x) / total,
      y: (props.mass * c.y + mass * point.y) / total,
      z: (props.mass * c.z + mass * point.z) / total,
    },
    inertia: props.inertia,
  }
}

/** Gives the chassis body its sprung mass and load now, not at the next world step. */
export const applyChassisMass = (chassis: RigidBody, props: MassProperties): void => {
  chassis.setAdditionalMassProperties(props.mass, props.centerOfMass, props.inertia, IDENTITY, true)
  chassis.recomputeMassPropertiesFromColliders()
}

/**
 * Default share of a load's extra sag the self-leveling takes back: the body still settles a little
 * and leans less than its load would make it.
 */
export const LEVELING = 0.7

/**
 * Self-leveling suspension: spring (and damper) rates per axle, relative to the tuning's for the
 * spec's sprung mass, written into `out`. Empty, the factory rates (see `factorySpringScales`); loaded,
 * `leveling` of the way (0 none, 1 all) to rates that carry the loaded body with every spring sagging the same.
 * Rates given by the spec (trailers) keep their spread: they only scale with the load.
 * Run when the load changes only.
 */
export const levelSprings = (spec: VehicleSpec, loaded: MassProperties, leveling: number, out: number[]): number[] => {
  const empty = factorySpringScales(spec)
  const full = spec.springScales ?? axleSpringScales({ axles: spec.axles, centerOfMass: loaded.centerOfMass })
  const heavier = loaded.mass / spec.mass
  for (let i = 0; i < empty.length; i++) out[i] = empty[i]! + leveling * (full[i]! * heavier - empty[i]!)
  return out
}
