import type { Vec3 } from '@/game/core/math'

/**
 * What a towing vehicle carries at its rear. `combined`: a ball on a pintle hook, both kinds of
 * drawbar trailer. Fifth wheels sit over the rear axle; `fifthCombined` is a height-adjustable one,
 * fitted only on trucks whose frame clears both trailer heights. `gooseneck`: a ball in a pick-up's
 * bed, just ahead of the rear axle (see `VehicleSpecBase.gooseneck`).
 */
export type HitchKind = 'ball' | 'hook' | 'combined' | 'fifthLow' | 'fifthHigh' | 'fifthCombined' | 'gooseneck'

/** What a trailer couples with: a ball coupler or a drawbar eye, a kingpin at either height, or a gooseneck's socket. */
export type CouplerKind = 'ball' | 'hook' | 'fifthLow' | 'fifthHigh' | 'gooseneck'

export const HITCH_KINDS: readonly HitchKind[] = ['ball', 'hook', 'combined', 'fifthLow', 'fifthHigh', 'fifthCombined', 'gooseneck']

/** Hitch of a vehicle, chassis space: the coupling point (ball center, hook throat, saddle top at the kingpin). */
export interface HitchSpec {
  kind: HitchKind
  mount: Vec3
}

/** Coupler of a trailer, chassis space: the point that meets the hitch's. */
export interface CouplerSpec {
  kind: CouplerKind
  mount: Vec3
  /**
   * Height-adjustable drawbar: coupling sets the eye up to this far (m) above or below `mount`, so
   * the trailer rides level behind a higher or lower hitch. Absent: fixed.
   */
  drawbarRange?: number
}

const ACCEPTS: Record<HitchKind, readonly CouplerKind[]> = {
  ball: ['ball'],
  hook: ['hook'],
  combined: ['ball', 'hook'],
  fifthLow: ['fifthLow'],
  fifthHigh: ['fifthHigh'],
  fifthCombined: ['fifthLow', 'fifthHigh'],
  gooseneck: ['gooseneck'],
}

/** Whether a hitch takes a coupler. Says nothing of whether the vehicle can pull the load. */
export const accepts = (hitch: HitchKind, coupler: CouplerKind): boolean => ACCEPTS[hitch].includes(coupler)

/** A vehicle's hitches: the rear one, and a gooseneck ball in the bed. Either, both or none. */
export interface Hitches {
  hitch?: HitchSpec
  gooseneck?: HitchSpec
}

/** The vehicle's hitch that takes `coupler`, if any. */
export const hitchFor = (vehicle: Hitches, coupler: CouplerKind): HitchSpec | undefined => {
  if (vehicle.hitch && accepts(vehicle.hitch.kind, coupler)) return vehicle.hitch
  if (vehicle.gooseneck && accepts(vehicle.gooseneck.kind, coupler)) return vehicle.gooseneck
  return undefined
}

/**
 * The bed is shared: a gooseneck ball sits on its floor, under the goods. Goods in the bed rule the
 * gooseneck out; a gooseneck trailer coupled rules loading the bed out.
 */
export const usableHitches = (vehicle: Hitches, bedLoaded: boolean): Hitches => (bedLoaded && vehicle.gooseneck ? { hitch: vehicle.hitch } : vehicle)

/** Whether goods may go into the vehicle's bed, given the coupler of the trailer it tows (if any). */
export const bedLoadable = (towing: CouplerKind | undefined): boolean => towing !== 'gooseneck'

export const isFifthWheel =(kind: HitchKind | CouplerKind): boolean => kind.startsWith('fifth')

/**
 * Height between the two fifth-wheel levels, in meters: an adjustable saddle set to its high level
 * drops by this much for a low trailer.
 */
export const FIFTH_WHEEL_STEP = 0.3

/**
 * Ground heights the trailers are built for, in meters: a tow ball's center, and a combined hitch's
 * pintle throat (above the ball and ahead of it, toward the vehicle). Hitches fitted at these heights
 * (with a drop plate on lifted vehicles) tow their trailers level.
 */
export const BALL_HEIGHT = 0.45
/** Pintle throat of a combined hitch relative to its ball (the mount), chassis space. */
export const COMBINED_HOOK_OFFSET: Vec3 = { x: 0, y: 0.08, z: -0.12 }

/**
 * Coupling point of `hitch` for `coupler`, chassis space, written into `out`: the hitch mount (a
 * ball's center, a hook's throat, a saddle's top); on a combined hitch taking a drawbar eye, its
 * pintle throat; for an adjustable saddle (mounted at its high level) taking a low kingpin, the
 * lowered saddle.
 */
export const hitchPoint = (hitch: HitchSpec, coupler: CouplerKind, out: Vec3): Vec3 => {
  const hook = hitch.kind === 'combined' && coupler === 'hook'
  out.x = hitch.mount.x
  out.y = hitch.mount.y - (hitch.kind === 'fifthCombined' && coupler === 'fifthLow' ? FIFTH_WHEEL_STEP : 0) + (hook ? COMBINED_HOOK_OFFSET.y : 0)
  out.z = hitch.mount.z + (hook ? COMBINED_HOOK_OFFSET.z : 0)
  return out
}

/**
 * How far apart, in meters, hitch and coupler may be for the driver to couple them: across the
 * ground, and in height (a jockey wheel cranks a drawbar up or down; a saddle's ramp lifts the
 * kingpin plate only a little).
 */
export const REACH = 0.6
export const DRAWBAR_HEIGHT_REACH = 0.35
export const KINGPIN_HEIGHT_REACH = 0.2

/**
 * Whether a coupler at `coupler` (world, +Y up) is in reach of a hitch point at `hitch` (world); an
 * adjustable drawbar (`drawbarRange`) reaches that much higher or lower. Returns the distance across
 * the ground, or Infinity out of reach.
 */
export const couplingGap = (hitch: Vec3, coupler: Vec3, kind: CouplerKind, drawbarRange = 0): number => {
  const dx = coupler.x - hitch.x
  const dz = coupler.z - hitch.z
  const across = Math.hypot(dx, dz)
  const height = (isFifthWheel(kind) ? KINGPIN_HEIGHT_REACH : DRAWBAR_HEIGHT_REACH) + drawbarRange
  return across <= REACH && Math.abs(coupler.y - hitch.y) <= height ? across : Infinity
}
