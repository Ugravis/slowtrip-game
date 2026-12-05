import type { Vec3 } from '@/game/core/math'
import { GOODS, GOOD_IDS, noGoods, type GoodId } from './goods'

/**
 * Load bay of a vehicle, chassis space (see `VehicleSpec`): the box the load fills, and what the
 * vehicle is rated to carry. Its springs are not: a full load sags them.
 */
export interface CargoBaySpec {
  /** Load box center, on the bay floor plus half its height. */
  center: Vec3
  halfExtents: Vec3
  /** Payload rating, in kg. */
  maxMass: number
  /** Usable room, in m³: less than the box, for the gaps between packages. */
  maxVolume: number
}

/**
 * What a vehicle carries: whole units of each good, within its bay's mass and volume ratings.
 * The load fills the bay from its floor up, like fuel in a tank: `share` of its height, by
 * whichever rating is nearer its limit. Every change bumps `version`: readers (physics, view,
 * HUD) compare versions instead of polling the counts.
 */
export class CargoHold {
  readonly counts: Record<GoodId, number> = noGoods()
  /** Load mass, in kg. */
  mass = 0
  /** Room taken, in m³. */
  volume = 0
  version = 0
  /** Fill level, 0 empty to 1 full: the larger of the mass and volume shares of the ratings. */
  share = 0
  /** Center of mass of the load, chassis space (the bay center when empty). */
  readonly center: Vec3

  constructor(public bay: CargoBaySpec | undefined) {
    this.center = { ...(bay?.center ?? { x: 0, y: 0, z: 0 }) }
  }

  /** Whether the load on board fits in `bay`. */
  fitsIn(bay: CargoBaySpec): boolean {
    return this.mass <= bay.maxMass && this.volume <= bay.maxVolume
  }

  /** Swaps the bay (another fit-out layout), the load staying on board: refused when it would not fit. */
  setBay(bay: CargoBaySpec): boolean {
    if (!this.fitsIn(bay)) return false
    this.bay = bay
    this.refresh()
    return true
  }

  /** Units of `good` that still fit, by mass and by volume. */
  room(good: GoodId): number {
    if (!this.bay) return 0
    const g = GOODS[good]
    // Small epsilon: a load filled to the exact rating must not lose its last unit to rounding.
    const byVolume = g.volume > 0 ? (this.bay.maxVolume - this.volume) / g.volume : Infinity
    return Math.max(0, Math.floor(Math.min((this.bay.maxMass - this.mass) / g.mass, byVolume) + 1e-9))
  }

  /** Adds up to `n` units; returns how many went in. */
  load(good: GoodId, n: number): number {
    const added = Math.min(Math.max(0, Math.floor(n)), this.room(good))
    if (added > 0) {
      this.counts[good] += added
      this.refresh()
    }
    return added
  }

  /** Takes out up to `n` units; returns how many came out. */
  unload(good: GoodId, n: number): number {
    const removed = Math.min(Math.max(0, Math.floor(n)), this.counts[good])
    if (removed > 0) {
      this.counts[good] -= removed
      this.refresh()
    }
    return removed
  }

  get empty(): boolean {
    return this.mass === 0
  }

  /** Totals, fill level, and the load's center: halfway up the filled part of the bay. */
  private refresh(): void {
    this.mass = 0
    this.volume = 0
    for (const id of GOOD_IDS) {
      this.mass += this.counts[id] * GOODS[id].mass
      this.volume += this.counts[id] * GOODS[id].volume
    }
    this.version++
    const bay = this.bay
    if (!bay) return
    this.share = Math.min(1, Math.max(this.mass / bay.maxMass, this.volume / bay.maxVolume))
    Object.assign(this.center, bay.center)
    this.center.y = bay.center.y - bay.halfExtents.y * (1 - this.share)
  }
}
