import type { Vec3 } from '@/game/core/math'
import type { FuelTank, VehicleDamage, VehicleSpec, VehicleUnitId } from '@/game/vehicle'

/** Who uses a zone: for now the driven vehicle, its driver at the wheel. */
export interface Interactor {
  vehicle: VehicleUnitId
  spec: VehicleSpec
  /** Chassis-space point to world space, written into `out`. */
  toWorld: (local: Vec3, out: Vec3) => Vec3
  /** Ground speed, in m/s. */
  speed: number
  fuel: FuelTank
  damage: VehicleDamage
  /** The coupled trailer has a load bay: a second hold, besides the vehicle's own. */
  trailerBay?: boolean
}

/**
 * What a zone offers the interactor right now: `prompt` names the message the HUD shows
 * (`interact.<prompt>`), `usable` whether holding the action key does something.
 */
export interface ZoneOffer {
  prompt: string
  usable: boolean
}

/**
 * Interactive element of the map: an area the player reaches, an action key held to use it.
 * Subclasses decide which point of the interactor must be in reach, what they offer and what
 * holding the key does. Plain TS: the scene only draws them and registers them.
 */
export abstract class InteractableZone {
  constructor(
    readonly id: string,
    /** Reach center, world space. */
    readonly center: Vec3,
    /** Horizontal reach, in meters. */
    readonly radius: number,
    /** Vertical reach above and below the center, in meters. */
    readonly height = 3,
  ) {}

  /** World point of the interactor that must be in reach, written into `out`. */
  protected abstract reachPoint(actor: Interactor, out: Vec3): Vec3

  abstract offer(actor: Interactor): ZoneOffer

  /** Called every physics step while the action key is held in reach and the offer is usable. */
  abstract hold(actor: Interactor, dt: number): void

  /** The key was let go, or the interactor left the zone, after at least one `hold`. */
  release(): void {}

  /** Horizontal distance from the reach point to the center, or Infinity when out of reach. */
  distance(actor: Interactor, scratch: Vec3): number {
    const p = this.reachPoint(actor, scratch)
    if (Math.abs(p.y - this.center.y) > this.height) return Infinity
    const d = Math.hypot(p.x - this.center.x, p.z - this.center.z)
    return d <= this.radius ? d : Infinity
  }
}
