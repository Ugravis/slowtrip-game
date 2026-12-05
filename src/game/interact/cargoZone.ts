import type { CargoSite } from '@/game/cargo'
import type { Vec3 } from '@/game/core/math'
import { InteractableZone, type Interactor, type ZoneOffer } from './interactableZone'

/** Loading needs the vehicle at rest: below this speed, in m/s. */
const STILL_SPEED = 0.5
/** Reach from the pad center, in meters: the vehicle's center must stop this close. */
export const CARGO_REACH = 6

export type CargoPrompt = 'openCargo' | 'closeCargo' | 'stopToLoad' | 'noCargoBay'

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Loading / unloading pad: the action key opens the site's cargo window, pressed again closes it.
 * The window stays open while the vehicle stands in reach; driving off closes it.
 */
export class CargoZone extends InteractableZone {
  /** The cargo window is open. */
  open = false
  /** The key is down since it toggled the window: holding it toggles nothing more. */
  private pressed = false

  /** `center`: middle of the pad, world space. */
  constructor(
    readonly site: CargoSite,
    center: Vec3,
  ) {
    super(site.id, center, CARGO_REACH)
  }

  protected reachPoint(actor: Interactor, out: Vec3): Vec3 {
    return actor.toWorld(ORIGIN, out)
  }

  offer(actor: Interactor): ZoneOffer & { prompt: CargoPrompt } {
    if (!actor.spec.cargo && !actor.trailerBay) return { prompt: 'noCargoBay', usable: false }
    if (Math.abs(actor.speed) > STILL_SPEED) {
      this.open = false
      return { prompt: 'stopToLoad', usable: false }
    }
    return { prompt: this.open ? 'closeCargo' : 'openCargo', usable: true }
  }

  hold(): void {
    if (this.pressed) return
    this.pressed = true
    this.open = !this.open
  }

  release(): void {
    this.pressed = false
  }
}
