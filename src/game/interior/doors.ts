import type { InteriorSpec } from './interiorSpec'

/** Seconds a door takes to open or close fully. */
export const DOOR_TIME = 0.7

/**
 * State of a room: open / closed each opening, how far its leaves have moved; on / off each switch.
 */
export class Doors {
  /** Per opening, in `spec.openings` order: wanted state. */
  readonly open: boolean[]
  /** Per opening: 0 closed to 1 open. */
  readonly progress: number[]
  /** Per switch, in `spec.switches` order. */
  readonly on: boolean[]

  constructor(readonly spec: InteriorSpec) {
    this.open = spec.openings.map(() => false)
    this.progress = spec.openings.map(() => 0)
    this.on = (spec.switches ?? []).map(() => false)
  }

  flip(i: number): void {
    this.on[i] = !this.on[i]
  }

  toggle(i: number): void {
    this.open[i] = !this.open[i]
  }

  /** Whether the walker can step through opening `i`: a walk-through doorway, fully open. */
  passable(i: number): boolean {
    return this.spec.openings[i]!.walkThrough !== false && this.open[i]! && this.progress[i]! >= 1
  }

  /** Moves the leaves toward their wanted state. */
  step(dt: number): void {
    for (let i = 0; i < this.progress.length; i++) {
      const target = this.open[i] ? 1 : 0
      const p = this.progress[i]!
      if (p === target) continue
      const d = dt / DOOR_TIME
      this.progress[i] = target > p ? Math.min(p + d, 1) : Math.max(p - d, 0)
    }
  }

  reset(): void {
    this.open.fill(false)
    this.progress.fill(0)
    this.on.fill(false)
  }
}
