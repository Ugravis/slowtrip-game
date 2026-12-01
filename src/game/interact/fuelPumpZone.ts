import type { Vec3 } from '@/game/core/math'
import { InteractableZone, type Interactor, type ZoneOffer } from './interactableZone'

/** Refueling needs the vehicle at rest: below this speed, in m/s. */
const STILL_SPEED = 0.5
/** Hose reach from the pump, in meters: the vehicle's filler must come this close. */
export const HOSE_REACH = 4

export type FuelPumpPrompt = 'refuel' | 'refueling' | 'tankFull' | 'stopToRefuel'

/** Fuel pump fed by an endless tank: holding the key fills the vehicle at the pump rate, capped by its filler neck. */
export class FuelPumpZone extends InteractableZone {
  private refueling = false

  constructor(
    id: string,
    /** Nozzle holster, world space. */
    nozzle: Vec3,
    /** Pump delivery, in liters per minute (real time). */
    readonly pumpRate: number,
  ) {
    super(id, nozzle, HOSE_REACH)
  }

  protected reachPoint(actor: Interactor, out: Vec3): Vec3 {
    return actor.toWorld(actor.spec.fuel.filler, out)
  }

  offer(actor: Interactor): ZoneOffer & { prompt: FuelPumpPrompt } {
    if (actor.fuel.full) return { prompt: 'tankFull', usable: false }
    if (Math.abs(actor.speed) > STILL_SPEED) return { prompt: 'stopToRefuel', usable: false }
    return { prompt: this.refueling ? 'refueling' : 'refuel', usable: true }
  }

  hold(actor: Interactor, dt: number): void {
    this.refueling = actor.fuel.refill(this.pumpRate, dt) > 0
  }

  override release(): void {
    this.refueling = false
  }
}
