import type { Vec3 } from '@/game/core/math'
import type { InteractableZone, Interactor, ZoneOffer } from './interactableZone'

/**
 * The map's interactive zones, and the one the interactor uses. Run once per physics step for
 * the driven vehicle only: a distance check per zone, no allocation.
 */
export class InteractionSystem {
  private readonly zones: InteractableZone[] = []
  /** Zone in reach (the nearest), or null. */
  current: InteractableZone | null = null
  /** What `current` offers, as of the last update. */
  offer: ZoneOffer | null = null
  private holding: InteractableZone | null = null
  private readonly scratch: Vec3 = { x: 0, y: 0, z: 0 }

  /** Every registered zone (debug markers). */
  get all(): readonly InteractableZone[] {
    return this.zones
  }

  /** Returns an unregister function. */
  add(zone: InteractableZone): () => void {
    this.zones.push(zone)
    return () => {
      const i = this.zones.indexOf(zone)
      if (i >= 0) this.zones.splice(i, 1)
      if (this.current === zone) this.clear()
    }
  }

  /** `actor` null: nobody can interact (on foot, flying). `held`: action key down. */
  update(actor: Interactor | null, held: boolean, dt: number): void {
    let best: InteractableZone | null = null
    if (actor) {
      let bestDistance = Infinity
      for (const z of this.zones) {
        const d = z.distance(actor, this.scratch)
        if (d < bestDistance) {
          best = z
          bestDistance = d
        }
      }
    }
    if (this.holding && (!held || this.holding !== best)) {
      this.holding.release()
      this.holding = null
    }
    this.current = best
    if (!best || !actor) {
      this.offer = null
      return
    }
    let offer = best.offer(actor)
    if (held && offer.usable) {
      best.hold(actor, dt)
      this.holding = best
      offer = best.offer(actor)
    }
    this.offer = offer
  }

  clear(): void {
    this.current = null
    this.offer = null
    this.holding = null
  }
}
