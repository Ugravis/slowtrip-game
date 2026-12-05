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
  /** Per fixture door (`spec.fixtures`): wanted state, and 0 closed to 1 open. */
  readonly fixtureOpen: boolean[]
  readonly fixtureProgress: number[]
  /** Seats folded into the bed, wanted and how far (0 seats, 1 bed). */
  night = false
  nightProgress = 0

  constructor(readonly spec: InteriorSpec) {
    this.open = spec.openings.map(() => false)
    this.progress = spec.openings.map(() => 0)
    this.on = (spec.switches ?? []).map(() => false)
    this.fixtureOpen = (spec.fixtures ?? []).map(() => false)
    this.fixtureProgress = (spec.fixtures ?? []).map(() => 0)
  }

  toggleFixture(i: number): void {
    this.fixtureOpen[i] = !this.fixtureOpen[i]
  }

  toggleNight(): void {
    this.night = !this.night
  }

  /** A leaf or the bed is still moving toward its wanted state. */
  get moving(): boolean {
    return (
      this.progress.some((p, i) => p !== (this.open[i] ? 1 : 0)) ||
      this.fixtureProgress.some((p, i) => p !== (this.fixtureOpen[i] ? 1 : 0)) ||
      this.nightProgress !== (this.night ? 1 : 0)
    )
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
    const d = dt / DOOR_TIME
    const toward = (p: number, target: number): number => (target > p ? Math.min(p + d, target) : Math.max(p - d, target))
    for (let i = 0; i < this.progress.length; i++) this.progress[i] = toward(this.progress[i]!, this.open[i] ? 1 : 0)
    for (let i = 0; i < this.fixtureProgress.length; i++) this.fixtureProgress[i] = toward(this.fixtureProgress[i]!, this.fixtureOpen[i] ? 1 : 0)
    this.nightProgress = toward(this.nightProgress, this.night ? 1 : 0)
  }

  reset(): void {
    this.open.fill(false)
    this.progress.fill(0)
    this.on.fill(false)
    this.fixtureOpen.fill(false)
    this.fixtureProgress.fill(0)
    this.night = false
    this.nightProgress = 0
  }
}
