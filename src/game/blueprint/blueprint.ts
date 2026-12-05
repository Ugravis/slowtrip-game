import type { Vec3 } from '@/game/core/math'
import { rampPose, slideDepth, stepRampBox, type CouplerKind, type HitchKind, type TrailerDefinition, type TrailerLook, type TrailerSpec } from '@/game/trailer'
import {
  DIFF_DROP,
  buildDrivelineLayout,
  buildFrameLayout,
  buildTrackDriveLayout,
  buildWheelSpecs,
  totalMass,
  type Box,
  type VehicleCategory,
  type VehicleDefinition,
  type TrackedSpec,
  type VehicleSpec,
  type VehicleTuning,
} from '@/game/vehicle'

/**
 * Static drawing of a vehicle or a trailer for the blueprint page: every modeled part as a simple solid,
 * at rest on flat ground. Ground space: chassis axes (forward is -Z, +X right), y = 0 on the ground.
 * Rendering only.
 */

/** Drawing layers, in drawing order (back to front). */
export const BLUEPRINT_LAYERS = [
  'body',
  'bay',
  'cargo',
  'fitout',
  'frame',
  'stand',
  'ramp',
  'fuel',
  'axle',
  'suspension',
  'wheel',
  'halfShaft',
  'propshaft',
  'differential',
  'transfer',
  'gearbox',
  'hydraulic',
  'engine',
  'winch',
  'hitch',
  'coupler',
  'towPoint',
  'centerOfMass',
] as const
export type BlueprintLayer = (typeof BLUEPRINT_LAYERS)[number]

export type BlueprintShape =
  /** A box, tilted `tiltX` radians about +X (positive points +Z down) when given. */
  | { shape: 'box'; center: Vec3; size: Vec3; tiltX?: number }
  /** A cylinder lying along X (wheels, axle tubes) or Z (saddle tanks). */
  | { shape: 'cylinder'; axis: 'x' | 'z'; center: Vec3; radius: number; length: number }
  /** A shaft or a coil-over, between two points. */
  | { shape: 'rod'; from: Vec3; to: Vec3; radius: number }
  /** A mounting point (tow eye, fairlead, hitch, filler, center of mass): drawn as a marker. */
  | { shape: 'point'; at: Vec3 }

export type BlueprintPart = BlueprintShape & { layer: BlueprintLayer }

export interface Blueprint {
  parts: BlueprintPart[]
  /** Bounds of every part, ground space. */
  min: Vec3
  max: Vec3
  /** Chassis origin height above the ground at rest. */
  rideHeight: number
  /** Lowest point of anything but the wheels and stands, above the ground. */
  groundClearance: number
}

/** Shaft radii, as `Driveline` draws them. */
const PROP_RADIUS = 0.035
const HALF_SHAFT_RADIUS = 0.028
const SPRING_RADIUS = 0.085
/** Torsion arms and bars, bogie beams, rigid track frames. */
const ARM_RADIUS = 0.05
const DIFF_SIZE = 0.22

type Definition = VehicleDefinition | TrailerDefinition

export const isTrailer = (spec: VehicleSpec): spec is TrailerSpec => 'coupler' in spec

/**
 * Spring length at rest: the rest length less the static sag. Springs are rated per axle for the weight
 * they carry (`factorySpringScales`), so every one sags about g / (wheels · stiffness).
 */
const restSpringLength = (spec: VehicleSpec, tuning: VehicleTuning): number => {
  const sag = 9.81 / (spec.axles.length * 2 * tuning.stiffness)
  return Math.max(tuning.restLength - tuning.maxTravel, tuning.restLength - sag)
}

/** Hub height of each axle at rest, chassis space. */
const restHubY = (spec: VehicleSpec, tuning: VehicleTuning): number[] => {
  const length = restSpringLength(spec, tuning)
  return spec.axles.map(() => (spec.kind !== 'solidAxle' ? spec.mountHeight - length : spec.springTopY - length - spec.seatY))
}

const boxPart = (layer: BlueprintLayer, b: Box): BlueprintPart => ({
  layer,
  shape: 'box',
  center: { ...b.center },
  size: { x: b.size[0], y: b.size[1], z: b.size[2] },
})

const halfBox = (layer: BlueprintLayer, center: Vec3, h: Vec3): BlueprintPart => ({ layer, shape: 'box', center: { ...center }, size: { x: h.x * 2, y: h.y * 2, z: h.z * 2 } })

const shift = (p: Vec3, dy: number): Vec3 => ({ x: p.x, y: p.y + dy, z: p.z })

/** Corners of a box tilted about +X, as three.js turns it (`rotation.x`). */
export const boxCorners = (center: Vec3, size: Vec3, tiltX = 0): Vec3[] => {
  const c = Math.cos(tiltX)
  const s = Math.sin(tiltX)
  const out: Vec3[] = []
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        const ly = (y * size.y) / 2
        const lz = (z * size.z) / 2
        out.push({ x: center.x + (x * size.x) / 2, y: center.y + ly * c - lz * s, z: center.z + ly * s + lz * c })
      }
  return out
}

/** The part's extent along one axis. */
export const partSpan = (p: BlueprintShape, k: 'x' | 'y' | 'z'): [number, number] => {
  switch (p.shape) {
    case 'box': {
      if (!p.tiltX) return [p.center[k] - p.size[k] / 2, p.center[k] + p.size[k] / 2]
      const v = boxCorners(p.center, p.size, p.tiltX).map((c) => c[k])
      return [Math.min(...v), Math.max(...v)]
    }
    case 'cylinder': {
      const half = k === p.axis ? p.length / 2 : p.radius
      return [p.center[k] - half, p.center[k] + half]
    }
    case 'rod':
      return [Math.min(p.from[k], p.to[k]) - p.radius, Math.max(p.from[k], p.to[k]) + p.radius]
    case 'point':
      return [p.at[k], p.at[k]]
  }
}

const moved = (p: BlueprintPart, dy: number): BlueprintPart => {
  switch (p.shape) {
    case 'box':
    case 'cylinder':
      return { ...p, center: shift(p.center, dy) }
    case 'rod':
      return { ...p, from: shift(p.from, dy), to: shift(p.to, dy) }
    case 'point':
      return { ...p, at: shift(p.at, dy) }
  }
}

/** Body, frame, tanks, wheels and springs: what vehicles and trailers share. */
const chassisParts = (spec: VehicleSpec, hubY: number[], add: (p: BlueprintPart) => void): void => {
  for (const b of spec.body) add(halfBox('body', b.center, b.halfExtents))
  if (spec.cargo) add(halfBox('cargo', spec.cargo.center, spec.cargo.halfExtents))
  for (const f of spec.interior?.furniture ?? []) add({ layer: 'fitout', shape: 'box', center: { ...f.center }, size: { ...f.size } })

  const frame = buildFrameLayout(spec)
  for (const b of [...frame.rails, ...frame.crossmembers]) add(boxPart('frame', b))

  for (const t of spec.fuel.tanks) {
    if (t.shape === 'box') add({ layer: 'fuel', shape: 'box', center: { ...t.center }, size: { ...t.size } })
    else add({ layer: 'fuel', shape: 'cylinder', axis: 'z', center: { ...t.center }, radius: t.size.x / 2, length: t.size.z })
  }
  if (spec.fuel.capacity > 0) add({ layer: 'fuel', shape: 'point', at: { ...spec.fuel.filler } })

  // Axles: wheels, springs, and on solid axles the housing and its tube.
  const halfTrack = spec.track / 2
  spec.axles.forEach((axle, a) => {
    const y = hubY[a]!
    if (spec.kind === 'solidAxle') {
      add(halfBox('axle', { x: 0, y, z: axle.z }, spec.housingHalfExtents))
      add({ layer: 'axle', shape: 'cylinder', axis: 'x', center: { x: 0, y, z: axle.z }, radius: 0.035, length: spec.track })
    }
    for (const side of [-1, 1]) {
      const top = spec.kind !== 'solidAxle' ? spec.mountHeight : spec.springTopY
      const seat = spec.kind !== 'solidAxle' ? y : y + spec.seatY
      if (spec.kind !== 'tracked' || (spec.suspension.kind === 'coil' && !spec.bogies))
        add({ layer: 'suspension', shape: 'rod', from: { x: side * spec.springSpacing, y: top, z: axle.z }, to: { x: side * spec.springSpacing, y: seat, z: axle.z }, radius: SPRING_RADIUS })
      add({ layer: 'wheel', shape: 'cylinder', axis: 'x', center: { x: side * halfTrack, y, z: axle.z }, radius: spec.wheelRadius, length: spec.wheelWidth })
    }
  })
  if (spec.kind === 'tracked') runningGearParts(spec, hubY, add)
  for (const w of spec.winches ?? []) add({ layer: 'winch', shape: 'point', at: { ...w.mount } })
  for (const t of spec.towPoints) add({ layer: 'towPoint', shape: 'point', at: { ...t.mount } })
}

/**
 * Tracks' suspension beyond coil-overs, at rest: torsion arms and their bars across the hull; bogie beams
 * and the spring over each pivot; rigid track frames hinged at the rear and the equalizer bar across them.
 */
const runningGearParts = (spec: TrackedSpec, hubY: number[], add: (p: BlueprintPart) => void): void => {
  const susp = spec.suspension
  const zs = spec.axles.map((a) => a.z)
  const rod = (layer: 'axle' | 'suspension', from: Vec3, to: Vec3, radius: number): void => add({ layer, shape: 'rod', from, to, radius })
  for (const side of [-1, 1]) {
    const x = side * spec.springSpacing
    if (susp.kind === 'torsion' && !spec.bogies) {
      const c = Math.cos(susp.armAngle)
      const sn = Math.sin(susp.armAngle)
      zs.forEach((z, a) => {
        const pivot = { x, y: hubY[a]! + sn * susp.armLength, z: z - c * susp.armLength }
        rod('axle', pivot, { x, y: hubY[a]!, z }, ARM_RADIUS)
        if (side < 0) rod('axle', pivot, { ...pivot, x: -x }, ARM_RADIUS)
      })
    }
    if (spec.bogies)
      for (let a = 0; a + 1 < zs.length; a += 2) {
        rod('axle', { x, y: hubY[a]!, z: zs[a]! }, { x, y: hubY[a + 1]!, z: zs[a + 1]! }, ARM_RADIUS)
        const mid = { x, y: (hubY[a]! + hubY[a + 1]!) / 2, z: (zs[a]! + zs[a + 1]!) / 2 }
        if (susp.kind === 'torsion') {
          // The beam on a torsion arm's end.
          const pivot = { x, y: mid.y + Math.sin(susp.armAngle) * susp.armLength, z: mid.z - Math.cos(susp.armAngle) * susp.armLength }
          rod('axle', pivot, mid, ARM_RADIUS)
          if (side < 0) rod('axle', pivot, { ...pivot, x: -x }, ARM_RADIUS)
        } else rod('suspension', { ...mid, y: spec.mountHeight }, mid, SPRING_RADIUS)
      }
    // Rigid frames: oscillating ones reach back to their hinge, welded ones span the road wheels only.
    if (susp.kind === 'rigid') rod('axle', { x, y: hubY[0]!, z: zs[0]! }, { x, y: hubY[0]!, z: susp.maxAngle > 0 ? susp.pivotZ : zs[zs.length - 1]! }, ARM_RADIUS)
  }
  if (susp.kind === 'rigid') {
    const x = spec.springSpacing
    const y = hubY[0]!
    // Oscillating: the equalizer bar across the noses and the pivot shaft at the back. Welded: two cross beams.
    const across = susp.maxAngle > 0 ? [zs[0]!, susp.pivotZ] : [zs[0]! + 0.6, zs[zs.length - 1]! - 0.6]
    for (const z of across) rod('axle', { x: -x, y, z }, { x, y, z }, ARM_RADIUS)
  }
}

/** Tracks: the engine, its drive to the sprockets (see `buildTrackDriveLayout`), the hitch. */
const trackDriveParts = (spec: TrackedSpec, add: (p: BlueprintPart) => void): void => {
  const { center: e, size, bay } = spec.engine
  add(boxPart('bay', { center: { ...bay.center }, size: [bay.size.x, bay.size.y, bay.size.z] }))
  add(boxPart('engine', { center: { ...e }, size: [size.x, size.y, size.z] }))
  for (const p of buildTrackDriveLayout(spec)) add(p)
  if (spec.hitch) add({ layer: 'hitch', shape: 'point', at: { ...spec.hitch.mount } })
}

/** Engine, gearbox, transfer case and shafts, as `Driveline` draws them; the hitch. */
const drivelineParts = (spec: VehicleSpec, hubY: number[], add: (p: BlueprintPart) => void): void => {
  if (spec.kind === 'tracked') {
    trackDriveParts(spec, add)
    return
  }
  const wheels = buildWheelSpecs(spec)
  const layout = buildDrivelineLayout(spec)
  const halfTrack = spec.track / 2
  add(boxPart('bay', layout.bay))
  // A differential on each driven axle (all of them with a transfer case), half-shafts to the hubs,
  // propshafts chained from the gearbox or transfer case.
  const diffs: (Vec3 | null)[] = spec.axles.map((axle, a) => {
    if (!layout.transferCase && !wheels[a * 2]!.driven) return null
    return { x: 0, y: spec.kind === 'solidAxle' ? hubY[a]! : wheels[a * 2]!.mount.y - DIFF_DROP, z: axle.z }
  })
  const diffSize = spec.kind === 'solidAxle' ? spec.diffRadius * 2.1 : DIFF_SIZE
  diffs.forEach((d, a) => {
    if (!d) return
    add({ layer: 'differential', shape: 'box', center: d, size: { x: diffSize, y: diffSize, z: diffSize } })
    for (const side of [-1, 1]) add({ layer: 'halfShaft', shape: 'rod', from: d, to: { x: side * halfTrack, y: hubY[a]!, z: d.z }, radius: HALF_SHAFT_RADIUS })
    const source = layout.propSource[a]!
    const from = source < 0 ? layout.propFrom : diffs[source]
    if (from) add({ layer: 'propshaft', shape: 'rod', from: { ...from }, to: d, radius: PROP_RADIUS })
  })
  const input = layout.gearboxOut && layout.transferIn ? [layout.gearboxOut, layout.transferIn] : layout.clutchShaft
  if (input) add({ layer: 'propshaft', shape: 'rod', from: { ...input[0]! }, to: { ...input[1]! }, radius: PROP_RADIUS * 1.3 })
  if (layout.transferCase) add(boxPart('transfer', layout.transferCase))
  add(boxPart('gearbox', layout.gearbox))
  add(boxPart('engine', layout.engine))
  if (layout.sump) add(boxPart('engine', layout.sump))
  if (spec.hitch) add({ layer: 'hitch', shape: 'point', at: { ...spec.hitch.mount } })
  if (spec.gooseneck) add({ layer: 'hitch', shape: 'point', at: { ...spec.gooseneck.mount } })
}

/** Coupler, stands, and a carrier's ramps stowed for the road (see `RampsView`). */
const trailerParts = (spec: TrailerSpec, add: (p: BlueprintPart) => void): void => {
  add({ layer: 'coupler', shape: 'point', at: { ...spec.coupler.mount } })
  for (const s of spec.stands) add(halfBox('stand', s.center, s.halfExtents))
  const carrier = spec.carrier
  if (!carrier) return
  const r = carrier.ramps
  const pose = rampPose(r.kind, 0, r.maxAngle, { tilt: 0, slide: 0, drop: 0 })
  const depth = slideDepth(carrier, spec.body)
  const hingeY = r.hinge.y - pose.drop * depth
  const hingeZ = r.hinge.z + pose.slide * r.length
  // The plank hangs under its hinge line and runs back from it before the tilt.
  const c = Math.cos(pose.tilt)
  const s = Math.sin(pose.tilt)
  const ly = -r.thickness / 2
  const lz = r.length / 2
  for (const x of r.lanes)
    add({ layer: 'ramp', shape: 'box', center: { x, y: hingeY + ly * c - lz * s, z: hingeZ + ly * s + lz * c }, size: { x: r.width, y: r.thickness, z: r.length }, tiltX: pose.tilt })
  if (carrier.steps) {
    const b = stepRampBox(carrier.steps)
    for (const x of carrier.steps.lanes)
      add({ layer: 'ramp', shape: 'box', center: { x, y: b.y, z: b.z }, size: { x: carrier.steps.width, y: carrier.steps.thickness, z: b.halfLength * 2 }, tiltX: b.tilt })
  }
}

/** Every modeled part of a vehicle or a trailer at rest on flat ground (a trailer level, as coupled). */
export const buildBlueprint = ({ spec, tuning }: Definition): Blueprint => {
  const parts: BlueprintPart[] = []
  const add = (p: BlueprintPart): void => void parts.push(p)
  const hubY = restHubY(spec, tuning)
  chassisParts(spec, hubY, add)
  if (isTrailer(spec)) trailerParts(spec, add)
  else drivelineParts(spec, hubY, add)
  add({ layer: 'centerOfMass', shape: 'point', at: { ...spec.centerOfMass } })

  // Wheels on the ground: the lowest hub decides.
  const rideHeight = spec.wheelRadius - Math.min(...hubY)
  const placed = parts.map((p) => moved(p, rideHeight))
  const lo = { x: Infinity, y: Infinity, z: Infinity }
  const hi = { x: -Infinity, y: -Infinity, z: -Infinity }
  let groundClearance = Infinity
  for (const p of placed) {
    for (const k of ['x', 'y', 'z'] as const) {
      const [a, b] = partSpan(p, k)
      lo[k] = Math.min(lo[k], a)
      hi[k] = Math.max(hi[k], b)
    }
    if (p.layer !== 'wheel' && p.layer !== 'stand' && p.shape !== 'point') groundClearance = Math.min(groundClearance, partSpan(p, 'y')[0])
  }
  return { parts: placed, min: lo, max: hi, rideHeight, groundClearance }
}

/** Wheels' suspension, or the tracks' running gear: road wheels on coils or torsion bars, bogies, rigid frames. */
export type Suspension = 'independent' | 'solidAxle' | 'tracksCoil' | 'tracksTorsion' | 'tracksBogie' | 'tracksBogieTorsion' | 'tracksRigid'

const suspensionOf = (spec: VehicleSpec): Suspension => {
  if (spec.kind !== 'tracked') return spec.kind
  if (spec.bogies) return spec.suspension.kind === 'torsion' ? 'tracksBogieTorsion' : 'tracksBogie'
  return spec.suspension.kind === 'torsion' ? 'tracksTorsion' : spec.suspension.kind === 'rigid' ? 'tracksRigid' : 'tracksCoil'
}

/** What the blueprint page filters vehicles on, all read from the configs. */
export interface VehicleTraits {
  kind: 'vehicle'
  category: VehicleCategory
  suspension: Suspension
  /** Wheels, then driven wheels in two-wheel drive or all of them with all-wheel drive: "6x4". */
  formula: string
  axleCount: number
  allWheelDrive: boolean
  diffLock: boolean
  lowRange: boolean
  /** Road car unibody (engine at the driven axle) or ladder frame. */
  construction: 'unibody' | 'ladder'
  winches: number
  hitch: HitchKind | null
  /** A gooseneck ball in the bed, besides the rear hitch. */
  gooseneck: boolean
  cargo: boolean
  /** A room fitted out inside (see `InteriorSpec`). */
  fitout: boolean
  rearSteer: boolean
  totalMass: number
}

export const vehicleTraits = (def: VehicleDefinition): VehicleTraits => {
  const { spec } = def
  const wheels = spec.axles.length * 2
  const driven = spec.driveline.allWheelDrive ? wheels : spec.axles.filter((a) => a.driven).length * 2
  return {
    kind: 'vehicle',
    category: def.category,
    suspension: suspensionOf(spec),
    formula: `${wheels}x${driven}`,
    axleCount: spec.axles.length,
    allWheelDrive: spec.driveline.allWheelDrive,
    diffLock: spec.driveline.diffLock,
    lowRange: spec.gearbox.lowRange,
    construction: spec.roadLayout ? 'unibody' : 'ladder',
    winches: spec.winches?.length ?? 0,
    hitch: spec.hitch?.kind ?? null,
    gooseneck: spec.gooseneck !== undefined,
    cargo: spec.cargo !== undefined,
    fitout: spec.interior !== undefined,
    rearSteer: spec.rearSteerCenter !== undefined && spec.axles.some((a) => a.rearSteer),
    totalMass: totalMass(spec),
  }
}

/** What a trailer carries: goods in its bay, vehicles on its deck, or a liquid. */
export type TrailerUse = 'goods' | 'vehicles' | 'liquid'

export interface TrailerTraits {
  kind: 'trailer'
  coupler: CouplerKind
  use: TrailerUse
  look: TrailerLook
  axleCount: number
  totalMass: number
  /** A room fitted out inside (see `InteriorSpec`). */
  fitout: boolean
}

export const trailerTraits = ({ spec }: TrailerDefinition): TrailerTraits => ({
  kind: 'trailer',
  coupler: spec.coupler.kind,
  use: spec.carrier ? 'vehicles' : spec.liquid ? 'liquid' : 'goods',
  look: spec.look,
  axleCount: spec.axles.length,
  totalMass: spec.mass,
  fitout: spec.interior !== undefined,
})
