import type { Vec3 } from '@/game/core/math'
import type { Anchor } from '@/game/winch'
import type { GoodId } from '@/game/cargo'
import type { HeightBlock, Placement } from './blocks'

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

/** Fuel pump on the floor, fed by an endless above-ground tank lying along Z. */
export interface LabFuelPump {
  id: string
  /** Pump base center: also the hose reach center. */
  position: Vec3
  /** Delivery, in liters per minute (real time). */
  rate: number
  tank: { center: Vec3; diameter: number; length: number }
}

/** Open-air repair pad, north-bound, with a parts container and crates along its east side. */
export interface LabRepairBay {
  id: string
  /** Pad center, on the floor: also the repair reach center. */
  center: Vec3
  /** Pad extents, in meters: across (X), along (Z). */
  width: number
  length: number
}

/** Garage hangar, north-bound: clear inside extents, in meters; `center` on the floor is also the garage reach center. */
export interface LabGarage {
  id: string
  center: Vec3
  width: number
  length: number
  height: number
}

/** Loading / unloading pad: what it supplies and takes (see `CargoSite`), its goods on the pad's right. */
export interface LabCargoSite {
  id: string
  /** Props: stacked goods (depot), a woodpile and a fire ring (refuge). */
  kind: 'depot' | 'refuge'
  supplies: GoodId[]
  accepts: GoodId[]
  /** Pad center, on the floor, and heading: also the reach center. */
  place: Placement
  /** Pad extents, in meters: across, along the heading. */
  width: number
  length: number
}

/** Steel recovery post, standing on `base`: a winch anchor. */
export interface LabBollard {
  base: Vec3
  height: number
  radius: number
}

export interface TestLabLayout {
  /** Side of the square floor, centered on the origin; also frames the map view. */
  size: number
  /** Floor rectangle replacing the square one. */
  floor?: LabBounds
  spawn: Vec3
  blocks: HeightBlock[]
  rocks: LabRock[]
  wood: LabWood[]
  stations: LabStation[]
  /** Knockable cone positions, on the floor. */
  cones: Vec3[]
  labels: LabLabel[]
  segments: LabSegment[]
  rings: LabRing[]
  pumps: LabFuelPump[]
  repairBays: LabRepairBay[]
  garages: LabGarage[]
  cargoSites: LabCargoSite[]
  bollards: LabBollard[]
  /** Winch anchors: the bollards, plus every prop strong enough to pull on. */
  anchors: Anchor[]
  /** Every prop considered as an anchor, kept or not: for the debug view. */
  anchorCandidates: AnchorCandidate[]
}

/** Why a prop is or is not a winch anchor: kept, dropped for a bigger one nearby, or too small to hold. */
export type AnchorCandidateStatus = 'kept' | 'cluster' | 'small'

export interface AnchorCandidate {
  anchor: Anchor
  status: AnchorCandidateStatus
}
