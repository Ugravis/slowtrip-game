import type { Vec3 } from '@/game/core/math'
import type { VehicleUnitId } from '@/game/vehicle'
import { InteractableZone, type Interactor, type ZoneOffer } from './interactableZone'

/** Entering the garage needs the vehicle at rest: below this speed, in m/s. */
const STILL_SPEED = 0.5
/** Reach from the hangar's center, in meters: the vehicle's center must stop this close. */
export const GARAGE_REACH = 5

export type GaragePrompt = 'openGarage' | 'stopToGarage'

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Garage hangar: one press of the action key, vehicle parked inside, opens the garage window
 * (`onOpen`, given the vehicle). Holding the key opens it once.
 */
export class GarageZone extends InteractableZone {
  /** The key is down since it opened the garage: holding it opens nothing more. */
  private pressed = false

  /** `center`: middle of the hangar floor, world space. */
  constructor(
    id: string,
    center: Vec3,
    private readonly onOpen: (vehicle: VehicleUnitId) => void,
  ) {
    super(id, center, GARAGE_REACH)
  }

  protected reachPoint(actor: Interactor, out: Vec3): Vec3 {
    return actor.toWorld(ORIGIN, out)
  }

  offer(actor: Interactor): ZoneOffer & { prompt: GaragePrompt } {
    if (Math.abs(actor.speed) > STILL_SPEED) return { prompt: 'stopToGarage', usable: false }
    return { prompt: 'openGarage', usable: true }
  }

  hold(actor: Interactor): void {
    if (this.pressed) return
    this.pressed = true
    this.onOpen(actor.vehicle)
  }

  override release(): void {
    this.pressed = false
  }
}
