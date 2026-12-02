import type { RigidBody } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { axleSpringScales } from './suspension'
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
 * spec's sprung mass, written into `out`. Empty, the factory rates (see `axleSpringScales`); loaded,
 * `leveling` of the way (0 none, 1 all) to rates that carry the loaded body with every spring sagging the same.
 * Run when the load changes only.
 */
export const levelSprings = (spec: VehicleSpec, loaded: MassProperties, leveling: number, out: number[]): number[] => {
  const empty = axleSpringScales(spec)
  const full = axleSpringScales({ axles: spec.axles, centerOfMass: loaded.centerOfMass })
  const heavier = loaded.mass / spec.mass
  for (let i = 0; i < empty.length; i++) out[i] = empty[i]! + leveling * (full[i]! * heavier - empty[i]!)
  return out
}
