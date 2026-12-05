import type { Vec3 } from '@/game/core/math'
import { InteractableZone, type Interactor, type ZoneOffer } from './interactableZone'

/** Repairing needs the vehicle at rest: below this speed, in m/s. */
const STILL_SPEED = 0.5
/** Reach from the bay center, in meters: the vehicle's center must stop this close. */
export const REPAIR_REACH = 5

export type RepairPrompt = 'repair' | 'noDamage' | 'stopToRepair'

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 }

/** Repair bay: one press of the action key, vehicle parked inside, restores it fully. */
export class RepairZone extends InteractableZone {
  /** `center`: middle of the bay floor, world space. */
  constructor(id: string, center: Vec3) {
    super(id, center, REPAIR_REACH)
  }

  protected reachPoint(actor: Interactor, out: Vec3): Vec3 {
    return actor.toWorld(ORIGIN, out)
  }

  offer(actor: Interactor): ZoneOffer & { prompt: RepairPrompt } {
    if (actor.damage.level <= 0) return { prompt: 'noDamage', usable: false }
    if (Math.abs(actor.speed) > STILL_SPEED) return { prompt: 'stopToRepair', usable: false }
    return { prompt: 'repair', usable: true }
  }

  hold(actor: Interactor): void {
    actor.damage.repair()
  }
}
