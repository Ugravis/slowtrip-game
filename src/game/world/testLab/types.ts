import type { Vec3 } from '@/game/core/math'
import type { HeightBlock } from './blocks'

/** Text painted on a surface. Reads upright for a driver heading `yaw`; `pitch` tilts it onto a slope. */
export interface LabLabel {
  text: string
  position: Vec3
  yaw: number
  pitch: number
  /** Letter height, in meters. */
  size: number
}

/** Painted floor line. */
export interface LabSegment {
  ax: number
  az: number
  bx: number
  bz: number
  width: number
}

export interface LabRing {
  x: number
  z: number
  radius: number
  width: number
}

/** Low-poly boulder: convex hull of `points`, relative to `center`. */
export interface LabRock {
  center: Vec3
  points: Float32Array
}

/** Wooden piece: a cylinder lying along `yaw` (branch, log) or standing upright (stump). */
export interface LabWood {
  center: Vec3
  yaw: number
  upright: boolean
  length: number
  radius: number
}

export interface LabBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** A test station: where it starts (teleport target) and the area that counts as "in the station". */
export interface LabStation {
  id: string
  name: string
  start: { x: number; z: number; yaw: number }
  bounds: LabBounds
}

export interface TestLabLayout {
  /** Side of the square floor, centered on the origin. */
  size: number
  spawn: Vec3
  spawnRadius: number
  blocks: HeightBlock[]
  rocks: LabRock[]
  wood: LabWood[]
  stations: LabStation[]
  /** Knockable cone positions, on the floor. */
  cones: Vec3[]
  labels: LabLabel[]
  segments: LabSegment[]
  rings: LabRing[]
}
