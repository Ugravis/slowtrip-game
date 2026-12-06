import type { Vec3 } from '@/game/core/math'

/**
 * A hydraulic ram between two pins, drawn only: it follows the parts it joins (kinematics), it pushes nothing.
 * `base`: the barrel's pin, in the frame it is fixed to. `rod`: the rod's pin, in the moving part's frame (where it
 * is with the part at rest). The ram is closed at rest: its tubes are as long as the pins are apart then.
 * `stages`: tubes, barrel included: 2 for a plain ram, more for a telescopic one. `radius`: the barrel's outer
 * radius, each next tube `step` thinner.
 */
export interface RamSpec {
  base: Vec3
  rod: Vec3
  stages: number
  radius: number
  step: number
}

/** Share of each tube still inside the one under it at full stroke: no less, or it would pull out. */
export const RAM_OVERLAP = 0.15

/** Each tube's length: the pins' distance with the ram closed. */
export const ramClosedLength = (spec: RamSpec): number => distance(spec.base, spec.rod)

/** How far each tube sits out of the one under it, the ram `length` long between its pins: all stages alike. */
export const ramStageOffset = (closed: number, length: number, stages: number): number => Math.max(0, length - closed) / Math.max(1, stages - 1)

/** Whether a ram closed at `closed` reaches `length` with its tubes still `RAM_OVERLAP` inside each other. */
export const ramReaches = (closed: number, length: number, stages: number): boolean =>
  ramStageOffset(closed, length, stages) <= closed * (1 - RAM_OVERLAP) + 1e-9

export const ramTubeRadius = (spec: RamSpec, stage: number): number => spec.radius - stage * spec.step

export const distance = (a: Vec3, b: Vec3): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
