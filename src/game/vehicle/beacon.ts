/** Turns per second of a beacon's reflector. */
export const BEACON_SPEED = 1.5

/**
 * A vehicle's rotating beacons, all switched together: lit as the engine starts, dark as it stops, and
 * switched by hand in between (quick menu).
 */
export class Beacon {
  /** Lit. */
  on = false
  /** Engine state seen last step: only a start or a stop switches the beacon. */
  private engine = false

  /** Call once per step with the engine state. */
  follow(engine: boolean): void {
    if (engine === this.engine) return
    this.engine = engine
    this.on = engine
  }

  toggle(): void {
    this.on = !this.on
  }
}

/**
 * How much a reflector turned `angle` radians about the vertical faces a viewer at `toViewer` radians
 * (same axis), 0 to 1: a short flash as the beam sweeps past.
 */
export const beaconFlash = (angle: number, toViewer: number): number => Math.max(0, Math.cos(angle - toViewer)) ** 6
