import type { Vec3 } from '@/game/core/math'
import { bodyBounds, buildWheelSpecs, type VehicleSpec } from './vehicleConfig'

/** Independent suspension: the differential hangs from the frame, a little above the static hubs. */
export const DIFF_DROP = 0.42
/** Crankshaft height above the engine's lowest point (its sump), as a share of the engine's height. */
export const CRANK_HEIGHT = 0.3
/**
 * Stepped sump of a lengthwise engine on a ladder frame: shallow over the front axle, deep behind it.
 * The shallow part spans this share of the engine's length from its front...
 */
export const SUMP_FRONT = 0.45
/** ...and its bottom sits this share of the engine's height above the deep part's. */
export const SUMP_STEP = 0.15
/** The deep part's width, as a share of the engine's. */
const SUMP_WIDTH = 0.7
/** Gearbox output to transfer case: a short visible shaft, in meters. */
const TRANSFER_SHAFT = 0.15

/** Ladder frame rails: their distance from the center line, chassis space. */
export const RAIL_X = 0.45

/** Ladder frame rails when the spec gives none (the 4x4s'), chassis space. */
export const DEFAULT_FRAME = { bottom: -0.12, top: 0 }

/** Box size (x, y, z), in meters. */
export type Size = [number, number, number]

/** A box, chassis space: its center and size. */
export interface Box {
  center: Vec3
  size: Size
}

/** Where the engine, gearbox, transfer case and propshafts sit, chassis space. Rendering only. */
export interface DrivelineLayout {
  /** The engine down to its shallow sump, full length. */
  engine: Box
  /** The deep sump under the engine's rear, if stepped. */
  sump: Box | null
  /** The engine compartment (`EngineSpec.bay`). */
  bay: Box
  gearbox: Box
  /** Drop transfer case: all-wheel-drive ladder frames only. */
  transferCase: Box | null
  /** Its input, on the gearbox line; its output is `propFrom`. */
  transferIn: Vec3 | null
  /** Gearbox output shaft end, when it feeds a transfer case. */
  gearboxOut: Vec3 | null
  /**
   * Clutch shaft from the engine's rear face to a gearbox it is not bolted to: a mid engine's transaxle
   * sits behind the rear axle, the differential between them. Null when the gearbox is on the engine.
   */
  clutchShaft: [Vec3, Vec3] | null
  /** Where the propshafts start: the transfer case output, else the gearbox output; none on road cars. */
  propFrom: Vec3 | null
  /**
   * Per axle, where its propshaft comes from: -1 from `propFrom`, else the axle ahead of it in the
   * chain (through-drive: a tandem's second axle is fed through the first). Road cars: all -1.
   */
  propSource: number[]
}

const toSize = (v: Vec3): Size => [v.x, v.y, v.z]

/** Rail cross-section width, and crossmember width and height, in meters. */
const RAIL_WIDTH = 0.1
const CROSSMEMBER = 0.08
/** A road car's floor rails stop this far short of each wheel's arch. */
const ARCH_CLEARANCE = 0.08

/** Frame rails and crossmembers, chassis space. Rendering only. */
export interface FrameLayout {
  /** Rail segments, both sides. */
  rails: Box[]
  crossmembers: Box[]
}

/**
 * Ladder frames: two rails bumper to bumper, a crossmember at each end and over each axle. Road cars
 * (`roadLayout`): floor rails low along the sills, cut around each axle for the wheels and the arms
 * (independent suspension: nothing runs across there), a crossmember closing each segment.
 */
export const buildFrameLayout = (spec: VehicleSpec): FrameLayout => {
  const { min, max } = bodyBounds(spec)
  const { y, height } = frameRails(spec)
  const ends: [number, number] = [spec.frame?.front ?? min.z + 0.1, spec.frame?.rear ?? max.z - 0.1]
  const cross = (z: number): Box => ({ center: { x: 0, y, z }, size: [RAIL_X * 2, CROSSMEMBER, CROSSMEMBER] })
  const segments: [number, number][] = []
  if (spec.roadLayout) {
    const gap = spec.wheelRadius + ARCH_CLEARANCE
    let from = ends[0]
    for (const a of [...spec.axles].sort((p, q) => p.z - q.z)) {
      if (a.z - gap > from) segments.push([from, a.z - gap])
      from = Math.max(from, a.z + gap)
    }
    if (ends[1] > from) segments.push([from, ends[1]])
  } else segments.push(ends)
  const rails = segments.flatMap(([a, b]) =>
    [-1, 1].map((side): Box => ({ center: { x: side * RAIL_X, y, z: (a + b) / 2 }, size: [RAIL_WIDTH, height, b - a] })),
  )
  const crossZ = spec.roadLayout
    ? segments.flatMap(([a, b]) => [a + CROSSMEMBER / 2, b - CROSSMEMBER / 2])
    : [ends[0] + 0.05, ...spec.axles.map((a) => a.z).filter((z) => z > ends[0] + 0.1 && z < ends[1] - 0.1), ends[1] - 0.05]
  return { rails, crossmembers: crossZ.map(cross) }
}

/**
 * Height the independent suspension arms pivot at, chassis space: the frame rails, or on a road car
 * (its floor rails run low) the subframe across each axle, where the 4x4s' rails sit.
 */
export const armPivotY = (spec: VehicleSpec): number => (spec.roadLayout ? (DEFAULT_FRAME.bottom + DEFAULT_FRAME.top) / 2 : frameRails(spec).y)

/** Ladder frame rails, chassis space (see `VehicleSpecBase.frame`). */
export const frameRails = (spec: VehicleSpec): { bottom: number; top: number; y: number; height: number } => {
  const { bottom, top } = spec.frame ?? DEFAULT_FRAME
  return { bottom, top, y: (bottom + top) / 2, height: top - bottom }
}

/**
 * Propshaft chains from `fromZ`: the axles behind it, nearest first, each fed by the one ahead of it;
 * with `both`, likewise the axles ahead of it.
 */
const chainAxles = (spec: VehicleSpec, fromZ: number, both: boolean): number[] => {
  const source = spec.axles.map(() => -1)
  const order = spec.axles.map((a, i) => ({ z: a.z, i }))
  const rear = order.filter((a) => a.z > fromZ).sort((a, b) => a.z - b.z)
  const front = both ? order.filter((a) => a.z <= fromZ).sort((a, b) => b.z - a.z) : []
  for (const chain of [rear, front]) chain.forEach((a, k) => (source[a.i] = k === 0 ? -1 : chain[k - 1]!.i))
  return source
}

/**
 * Engines, gearboxes and transfer cases stand level, as built. Road cars (`roadLayout`): engine and
 * transaxle at the driven axle, no transfer case nor propshafts. Ladder frames: a stepped sump, the
 * gearbox bolted to the engine's rear face on the crankshaft line, sized after the engine (a truck's is
 * as big as a car's engine); with all-wheel drive, a drop transfer case just behind it.
 */
export const buildDrivelineLayout = (spec: VehicleSpec): DrivelineLayout => {
  const { center: e, size: es, bay } = spec.engine
  const bayBox = { center: { ...bay.center }, size: toSize(bay.size) }
  const bottom = e.y - es.y / 2
  const crank = bottom + es.y * CRANK_HEIGHT
  if (spec.roadLayout) {
    const wheels = buildWheelSpecs(spec)
    const a = Math.max(0, spec.axles.findIndex((x) => x.driven))
    const z = spec.axles[a]!.z
    const y = wheels[a * 2]!.mount.y - DIFF_DROP
    const transverse = spec.roadLayout === 'transverse'
    const gearboxSize: Size = transverse ? [0.3, 0.3, 0.35] : [0.3, 0.28, 0.4]
    const transaxle = { x: 0, y, z: z + 0.3 }
    return {
      engine: { center: { ...e }, size: toSize(es) },
      sump: null,
      bay: bayBox,
      // Transverse: gearbox at the engine's left end, its differential on the axle line.
      // Mid: transaxle behind the differential.
      gearbox: {
        center: transverse ? { x: e.x - es.x / 2 - gearboxSize[0] / 2, y: y + 0.05, z } : transaxle,
        size: gearboxSize,
      },
      transferCase: null,
      transferIn: null,
      gearboxOut: null,
      // Transverse: the gearbox is bolted to the engine's end. Mid: over the differential to the transaxle.
      clutchShaft: transverse
        ? null
        : [
            { x: e.x, y: crank, z: e.z + es.z / 2 },
            { x: 0, y, z: transaxle.z - gearboxSize[2] / 2 },
          ],
      propFrom: null,
      propSource: spec.axles.map(() => -1),
    }
  }
  const step = es.y * SUMP_STEP
  const back = e.z + es.z / 2
  const split = e.z - es.z / 2 + es.z * SUMP_FRONT
  const engine: Box = { center: { x: e.x, y: e.y + step / 2, z: e.z }, size: [es.x, es.y - step, es.z] }
  const sump: Box = {
    center: { x: e.x, y: bottom + step / 2, z: (split + back) / 2 },
    size: [es.x * SUMP_WIDTH, step, back - split],
  }
  const gearboxSize: Size = [es.x * 0.5, es.y * 0.5, es.z * 0.6]
  const gearbox: Box = { center: { x: 0, y: crank, z: back + gearboxSize[2] / 2 }, size: gearboxSize }
  const gearboxOut = { x: 0, y: crank, z: back + gearboxSize[2] }
  const base = { engine, sump, bay: bayBox, gearbox }
  if (!spec.driveline.allWheelDrive) {
    // Two-wheel drive: the propshaft runs from the gearbox to the driven axles.
    return {
      ...base,
      transferCase: null,
      transferIn: null,
      gearboxOut: null,
      clutchShaft: null,
      propFrom: gearboxOut,
      propSource: chainAxles(spec, gearboxOut.z, false),
    }
  }
  const k = es.x / 0.6
  const drop = spec.engine.transferDrop ?? 0.1
  const depth = 0.26 * k
  const transferIn = { x: 0, y: crank, z: gearboxOut.z + TRANSFER_SHAFT + depth / 2 }
  const propFrom = { ...transferIn, y: crank - drop }
  // From just above the input to just below the output.
  const transferCase: Box = { center: { ...transferIn, y: crank - drop / 2 }, size: [0.32 * k, drop + 0.2 * k, depth] }
  return { ...base, transferCase, transferIn, gearboxOut, clutchShaft: null, propFrom, propSource: chainAxles(spec, propFrom.z, true) }
}
