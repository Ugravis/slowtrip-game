import type { CargoHold } from './cargoHold'
import { GOOD_IDS, noGoods, type GoodId } from './goods'

export interface CargoSiteSpec {
  id: string
  /** Goods handed out, without limit. */
  supplies: GoodId[]
  /** Goods taken in, without limit. */
  accepts: GoodId[]
}

/** Loading / unloading site: an endless supply of some goods, an endless demand for others. */
export class CargoSite {
  /** Units delivered here so far. */
  readonly delivered: Record<GoodId, number> = noGoods()
  version = 0

  constructor(readonly spec: CargoSiteSpec) {}

  get id(): string {
    return this.spec.id
  }

  supplies(good: GoodId): boolean {
    return this.spec.supplies.includes(good)
  }

  accepts(good: GoodId): boolean {
    return this.spec.accepts.includes(good)
  }

  /** Loads up to `n` units of a supplied good into `hold`; returns how many went in. */
  loadInto(hold: CargoHold, good: GoodId, n: number): number {
    return this.supplies(good) ? hold.load(good, n) : 0
  }

  /** Whether `good` can be unloaded here: delivered when accepted, handed back when supplied. */
  takes(good: GoodId): boolean {
    return this.accepts(good) || this.supplies(good)
  }

  /** Unloads up to `n` units from `hold`; returns how many came out. Only accepted goods count as delivered. */
  unloadFrom(hold: CargoHold, good: GoodId, n: number): number {
    if (!this.takes(good)) return 0
    const done = hold.unload(good, n)
    if (done > 0 && this.accepts(good)) {
      this.delivered[good] += done
      this.version++
    }
    return done
  }

  /** Units of every accepted good delivered here so far. */
  totalDelivered(): number {
    let n = 0
    for (const id of GOOD_IDS) n += this.delivered[id]
    return n
  }
}
