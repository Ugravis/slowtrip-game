import type { Vec3 } from '@/game/core/math'
import { rampPose, slideDepth, stepRampBox, type CouplerKind, type HitchKind, type TrailerDefinition, type TrailerLook, type TrailerSpec } from '@/game/trailer'
import {
  DIFF_DROP,
  HEAD_LAMP,
  buildDrivelineLayout,
  buildFrameLayout,
  buildTrackDriveLayout,
  buildWheelSpecs,
  lampLayout,
  seatBoxes,
  totalMass,
  type Box,
  type VehicleCategory,
  type VehicleDefinition,
  type TrackedSpec,
  type VehicleSpec,
  type VehicleTuning,
  type VehicleUse,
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
  'seat',
  'frame',
  'hinge',
  'slewRing',
  'stand',
  'ramp',
  'fuel',
  'axle',
  'suspension',
  'damper',
  'wheel',
  'track',
  'halfShaft',
  'propshaft',
  'differential',
  'transfer',
  'gearbox',
  'hydraulic',
  'ram',
  'engine',
  'winch',
  'beacon',
  'lamp',
  'hitch',
  'coupler',
  'towPoint',
  'centerOfMass',
] as const
export type BlueprintLayer = (typeof BLUEPRINT_LAYERS)[number]

export type BlueprintShape =
  /** A box, tilted `tiltX` radians about +X (positive points +Z down) when given. */
  | { shape: 'box'; center: Vec3; size: Vec3; tiltX?: number }
  /**
   * A cylinder along X (wheels, axle tubes), Y (slewing rings) or Z (saddle tanks, steering wheels), tilted
   * `tiltX` radians about +X like a box when given.
   */
  | { shape: 'cylinder'; axis: 'x' | 'y' | 'z'; center: Vec3; radius: number; length: number; tiltX?: number }
  /** A track belt round its wheels at `x`: its center line in the side's (z, y) plane, closed. */
  | { shape: 'belt'; x: number; width: number; thickness: number; path: { y: number; z: number }[] }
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
  /** Lowest point of anything but the wheels, tracks and stands, above the ground. */
  groundClearance: number
}

/** Shaft radii, as `Driveline` draws them. */
const PROP_RADIUS = 0.035
const HALF_SHAFT_RADIUS = 0.028
const SPRING_RADIUS = 0.085
/** Torsion arms and bars, bogie beams, rigid track frames. */
const ARM_RADIUS = 0.05
const DIFF_SIZE = 0.22
/** Track belt thickness, as `TrackedRig` draws it: the road wheels' radius includes it. */
const BELT_THICKNESS = 0.06
/** Dampers on tracks' torsion arms, as `TrackedRig` draws them: radius, share of the way down the arm, bracket over the hub. */
const DAMPER_RADIUS = 0.045
const DAMPER_AT = 0.6
const DAMPER_RISE = 0.35
/** Belt arcs' points round each wheel. */
const BELT_SEGMENTS = 48
/** Steering wheel rim's thickness. */
const STEERING_WHEEL_DEPTH = 0.05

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

/** Points round both end faces of a cylinder, tilted: its outline in any view is their hull. */
export const cylinderPoints = (p: Extract<BlueprintShape, { shape: 'cylinder' }>, segments = 16): Vec3[] => {
  const c = Math.cos(p.tiltX ?? 0)
  const s = Math.sin(p.tiltX ?? 0)
  const [a, b] = p.axis === 'x' ? (['y', 'z'] as const) : p.axis === 'y' ? (['x', 'z'] as const) : (['x', 'y'] as const)
  const out: Vec3[] = []
  for (const end of [-1, 1])
    for (let k = 0; k < segments; k++) {
      const t = (k / segments) * Math.PI * 2
      const l = { x: 0, y: 0, z: 0 }
      l[p.axis] = (end * p.length) / 2
      l[a] = Math.cos(t) * p.radius
      l[b] = Math.sin(t) * p.radius
      out.push({ x: p.center.x + l.x, y: p.center.y + l.y * c - l.z * s, z: p.center.z + l.y * s + l.z * c })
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
      if (p.tiltX) {
        const v = cylinderPoints(p).map((c) => c[k])
        return [Math.min(...v), Math.max(...v)]
      }
      const half = k === p.axis ? p.length / 2 : p.radius
      return [p.center[k] - half, p.center[k] + half]
    }
    case 'rod':
      return [Math.min(p.from[k], p.to[k]) - p.radius, Math.max(p.from[k], p.to[k]) + p.radius]
    case 'point':
      return [p.at[k], p.at[k]]
    case 'belt': {
      if (k === 'x') return [p.x - p.width / 2, p.x + p.width / 2]
      const v = p.path.map((q) => q[k])
      return [Math.min(...v) - p.thickness / 2, Math.max(...v) + p.thickness / 2]
    }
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
    case 'belt':
      return { ...p, path: p.path.map((q) => ({ y: q.y + dy, z: q.z })) }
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
      const radius = spec.kind === 'tracked' ? spec.wheelRadius - BELT_THICKNESS : spec.wheelRadius
      add({ layer: 'wheel', shape: 'cylinder', axis: 'x', center: { x: side * halfTrack, y, z: axle.z }, radius, length: spec.wheelWidth })
    }
  })
  if (spec.kind === 'tracked') {
    runningGearParts(spec, hubY, add)
    beltParts(spec, hubY, add)
  }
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
  const rod = (layer: 'axle' | 'suspension' | 'damper', from: Vec3, to: Vec3, radius: number): void => add({ layer, shape: 'rod', from, to, radius })
  // From the arm, part way to the hub (or the beam's middle), up to a bracket on the hull.
  const damper = (x: number, pivot: Vec3, end: { y: number; z: number }, restY: number): void =>
    rod(
      'damper',
      { x, y: pivot.y + (end.y - pivot.y) * DAMPER_AT, z: pivot.z + (end.z - pivot.z) * DAMPER_AT },
      { x, y: restY + DAMPER_RISE, z: pivot.z + (end.z - pivot.z) * DAMPER_AT },
      DAMPER_RADIUS,
    )
  for (const side of [-1, 1]) {
    const x = side * spec.springSpacing
    if (susp.kind === 'torsion' && !spec.bogies) {
      const c = Math.cos(susp.armAngle)
      const sn = Math.sin(susp.armAngle)
      zs.forEach((z, a) => {
        const pivot = { x, y: hubY[a]! + sn * susp.armLength, z: z - c * susp.armLength }
        rod('axle', pivot, { x, y: hubY[a]!, z }, ARM_RADIUS)
        if (side < 0) rod('axle', pivot, { ...pivot, x: -x }, ARM_RADIUS)
        if (susp.damped.includes(a)) damper(x, pivot, { y: hubY[a]!, z }, hubY[a]!)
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
          if (susp.damped.includes(a)) damper(x, pivot, mid, mid.y)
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

/** Convex hull of (z, y) points, counterclockwise (monotone chain). */
const hull2 = (pts: { y: number; z: number }[]): { y: number; z: number }[] => {
  const p = [...pts].sort((a, b) => a.z - b.z || a.y - b.y)
  const cross = (o: { y: number; z: number }, a: { y: number; z: number }, b: { y: number; z: number }) => (a.z - o.z) * (b.y - o.y) - (a.y - o.y) * (b.z - o.z)
  const half = (list: { y: number; z: number }[]) => {
    const out: { y: number; z: number }[] = []
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop()
      out.push(q)
    }
    out.pop()
    return out
  }
  return [...half(p), ...half([...p].reverse())]
}

/**
 * Sprocket and idler at the belt's ends, and the belt round them and the road wheels, at rest on flat ground:
 * taut, the hull of the wheels grown by half its thickness (smooth arcs, straight runs tangent to them).
 */
const beltParts = (spec: TrackedSpec, hubY: number[], add: (p: BlueprintPart) => void): void => {
  const half = BELT_THICKNESS / 2
  const wheels = [
    ...[spec.sprocket, spec.idler].map((w) => ({ y: w.y, z: w.z, r: w.radius + half })),
    ...spec.axles.map((a, i) => ({ y: hubY[i]!, z: a.z, r: spec.wheelRadius - half })),
  ]
  const path = hull2(
    wheels.flatMap((w) =>
      Array.from({ length: BELT_SEGMENTS }, (_, k) => {
        const t = (k / BELT_SEGMENTS) * Math.PI * 2
        return { z: w.z + Math.cos(t) * w.r, y: w.y + Math.sin(t) * w.r }
      }),
    ),
  )
  for (const side of [-1, 1]) {
    const x = (side * spec.track) / 2
    for (const w of [spec.sprocket, spec.idler]) add({ layer: 'wheel', shape: 'cylinder', axis: 'x', center: { x, y: w.y, z: w.z }, radius: w.radius, length: spec.wheelWidth })
    add({ layer: 'track', shape: 'belt', x, width: spec.wheelWidth, thickness: BELT_THICKNESS, path })
  }
}

/** Head and tail lamps (see `lampLayout`): a trailer's tail lamps only. */
const lampParts = (spec: VehicleSpec, tailOnly: boolean, add: (p: BlueprintPart) => void): void => {
  const lamps = lampLayout(spec, tailOnly)
  for (const h of lamps.head)
    add(
      lamps.headSize
        ? { layer: 'lamp', shape: 'box', center: { ...h }, size: { ...lamps.headSize } }
        : { layer: 'lamp', shape: 'cylinder', axis: 'z', center: { ...h }, radius: HEAD_LAMP.radius, length: HEAD_LAMP.depth },
    )
  for (const b of [...lamps.tail, ...(lamps.bar ? [lamps.bar] : [])]) add({ layer: 'lamp', shape: 'box', center: { ...b.center }, size: { ...b.size } })
}

/** Driver's seat and steering wheel, as `CockpitView` draws them; beacons; slewing ring; rams at rest. */
const equipmentParts = (spec: VehicleSpec, add: (p: BlueprintPart) => void): void => {
  if (spec.cockpit) {
    for (const b of seatBoxes(spec.cockpit)) add({ layer: 'seat', shape: 'box', center: { ...b.center }, size: { ...b.size }, tiltX: b.tilt || undefined })
    const w = spec.cockpit.wheel
    add({ layer: 'seat', shape: 'cylinder', axis: 'z', center: { ...w.center }, radius: w.radius, length: STEERING_WHEEL_DEPTH, tiltX: -w.tilt })
  }
  for (const b of spec.beacons ?? []) add({ layer: 'beacon', shape: 'point', at: { ...b } })
  if (spec.kind === 'tracked' && spec.swingRing) {
    const r = spec.swingRing
    add({ layer: 'slewRing', shape: 'cylinder', axis: 'y', center: { x: 0, y: r.y, z: r.z ?? 0 }, radius: r.radius, length: r.height })
  }
  if (spec.tipper) {
    const { ram, hinge, gate, body } = spec.tipper
    add({ layer: 'ram', shape: 'rod', from: { ...ram.base }, to: { ...ram.rod }, radius: ram.radius })
    // The bed's hinge pin across the frame's rear, and the tailgate's along its top, both as wide as the bed.
    const width = Math.max(...body.map((i) => spec.body[i]!.halfExtents.x)) * 2
    for (const h of [hinge, ...(gate ? [gate.hinge] : [])]) add({ layer: 'hinge', shape: 'cylinder', axis: 'x', center: { x: 0, y: h.y, z: h.z }, radius: Math.max(h.radius, 0.04), length: width })
  }
  // Steering rams either side of the hinge.
  if (spec.kind === 'independent' && spec.articulation) {
    const { base, rod, radius } = spec.articulation.ram
    for (const side of [-1, 1]) add({ layer: 'ram', shape: 'rod', from: { ...base, x: side * Math.abs(base.x) }, to: { ...rod, x: side * Math.abs(rod.x) }, radius })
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
  lampParts(spec, isTrailer(spec), add)
  if (isTrailer(spec)) trailerParts(spec, add)
  else {
    drivelineParts(spec, hubY, add)
    equipmentParts(spec, add)
  }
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
    if (p.layer !== 'wheel' && p.layer !== 'track' && p.layer !== 'stand' && p.shape !== 'point') groundClearance = Math.min(groundClearance, partSpan(p, 'y')[0])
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

/** The config's category, but tracks and an articulated frame first. */
export type VehicleClass = VehicleCategory | 'tracked' | 'articulated'

/** What the blueprint page filters vehicles on, all read from the configs. */
export interface VehicleTraits {
  kind: 'vehicle'
  category: VehicleClass
  use: VehicleUse | null
  suspension: Suspension
  /** Hydrostatic travel motors, or a gearbox and shafts. */
  transmission: 'mechanical' | 'hydrostatic'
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
  /** Hydraulic rams: a tipper's, an articulated frame's steering. */
  rams: boolean
  beacons: boolean
  /** Road wheels paired on bogies. */
  bogies: boolean
  totalMass: number
}

export const vehicleTraits = (def: VehicleDefinition): VehicleTraits => {
  const { spec } = def
  const wheels = spec.axles.length * 2
  const driven = spec.driveline.allWheelDrive ? wheels : spec.axles.filter((a) => a.driven).length * 2
  return {
    kind: 'vehicle',
    category: spec.kind === 'tracked' ? 'tracked' : spec.kind === 'independent' && spec.articulation ? 'articulated' : def.category,
    use: def.use ?? null,
    suspension: suspensionOf(spec),
    transmission: spec.kind === 'tracked' && spec.transmission.kind === 'hydrostatic' ? 'hydrostatic' : 'mechanical',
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
    rams: spec.tipper !== undefined || (spec.kind === 'independent' && spec.articulation !== undefined),
    beacons: (spec.beacons?.length ?? 0) > 0,
    bogies: spec.kind === 'tracked' && spec.bogies !== undefined,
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
