import type { Vec3 } from '@/game/core/math'
import { toWorld, type HeightBlock, type Placement } from './blocks'
import type { Anchor } from '@/game/winch'
import type { LabBollard, LabLabel, LabRing, LabRock, LabSegment, LabStation, LabWood } from './types'

/** Every obstacle lane starts on this line and runs north (-Z), away from the spawn. */
export const LANE_START_Z = -30
/** Teleport target: this far before the first obstacle, facing it. */
const START_BACK = 10
/** Lane area margin around the obstacles, for "in this station" detection. */
const MARGIN = 3

/** What a station adds to the lab. Only `station` is required. */
export interface StationOut {
  station: LabStation
  blocks?: HeightBlock[]
  labels?: LabLabel[]
  segments?: LabSegment[]
  rings?: LabRing[]
  rocks?: LabRock[]
  wood?: LabWood[]
  cones?: Vec3[]
  bollards?: LabBollard[]
  /** Anchors besides the props' (see `propAnchorCandidates`). */
  anchors?: Anchor[]
}

export const rad = (deg: number): number => (deg * Math.PI) / 180
/** Slope as a grade: 45° is 100 %. */
export const grade = (deg: number): string => `${deg}° · ${Math.round(Math.tan(rad(deg)) * 100)} %`

export const range = (from: number, to: number, step: number): number[] => {
  const n = Math.max(1, Math.round((to - from) / step))
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n)
}

export const CONCRETE: HeightBlock['color'] = [0.55, 0.55, 0.52]
export const ORANGE: HeightBlock['color'] = [0.8, 0.32, 0.08]
export const YELLOW: HeightBlock['color'] = [0.78, 0.6, 0.08]
export const BLUE: HeightBlock['color'] = [0.16, 0.34, 0.62]
export const EARTH: HeightBlock['color'] = [0.42, 0.3, 0.18]

export const lane = (x: number): Placement => ({ x, z: LANE_START_Z, yaw: 0 })
/** Placement `s` meters down the lane. */
export const at = (p: Placement, s: number): Placement => ({ ...toWorld(p, s, 0), yaw: p.yaw })

/** Label painted at lane coordinates (s, t), `y` above the floor, tilted by `pitch` onto a slope. */
export const label = (p: Placement, text: string, s: number, t = 0, y = 0, pitch = 0, size = 0.9): LabLabel => {
  const w = toWorld(p, s, t)
  return { text, position: { x: w.x, y, z: w.z }, yaw: p.yaw, pitch, size }
}
export const title = (p: Placement, text: string): LabLabel => label(p, text, -4, 0, 0, 0, 1.1)

/** Station along a lane: starts before its entry, covers `length` meters of a lane `halfWidth` wide. */
export const laneStation = (id: string, name: string, x: number, halfWidth: number, length: number): LabStation => ({
  id,
  name,
  start: { x, z: LANE_START_Z + START_BACK, yaw: 0 },
  bounds: {
    minX: x - halfWidth - MARGIN,
    maxX: x + halfWidth + MARGIN,
    minZ: LANE_START_Z - length - MARGIN,
    maxZ: LANE_START_Z + START_BACK + MARGIN,
  },
})
