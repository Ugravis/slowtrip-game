/** Seconds the ignition key is held before the engine catches: a light car's, and the heaviest vehicle's. */
const CRANK_TIME_LIGHT = 0.6
const CRANK_TIME_HEAVY = 2
/** Total masses, in kg, the two bounds apply at (a compact car, the 10x10). */
const MASS_LIGHT = 1300
const MASS_HEAVY = 21500

/**
 * Crank time of a vehicle, in seconds, from its total mass: a bigger engine takes longer to turn
 * over. Spread on a log scale, as the fleet spans more than tenfold in mass.
 */
export const crankTimeFor = (mass: number): number => {
  const k = Math.log(mass / MASS_LIGHT) / Math.log(MASS_HEAVY / MASS_LIGHT)
  return CRANK_TIME_LIGHT + (CRANK_TIME_HEAVY - CRANK_TIME_LIGHT) * Math.min(1, Math.max(0, k))
}

/**
 * Engine switch of one vehicle: held, the key cranks the engine until it starts (`crankTime`);
 * pressed while it runs, it stops it. Let go early, the crank starts over. A dry tank cranks but
 * never starts. After either outcome the key must be released before it acts again, so the
 * press that started the engine does not stop it.
 */
export class Ignition {
  /** Engine running. */
  on = false
  /** Cranking progress, 0 to 1; 0 when the key is not cranking. */
  progress = 0
  /** The last crank ran its course without the engine catching, and the key is still held. */
  failed = false
  /** Key down last step: a fresh press is a rising edge. */
  private held = false
  /** Key still down since it last started or stopped the engine (or failed to). */
  private latched = false

  /** `crankTime`: seconds the key is held before the engine catches (see `crankTimeFor`). */
  constructor(readonly crankTime: number) {}

  /** Call once per step. `key`: ignition key down; `fuel`: the engine can run (fuel left, not broken). */
  update(key: boolean, fuel: boolean, dt: number): void {
    const pressed = key && !this.held
    this.held = key
    if (!key) {
      this.latched = false
      this.progress = 0
      this.failed = false
      return
    }
    if (this.latched) return
    if (this.on) {
      if (pressed) this.stop()
      this.latched = true
      return
    }
    this.progress = Math.min(1, this.progress + dt / this.crankTime)
    if (this.progress < 1) return
    this.on = fuel
    this.failed = !fuel
    this.progress = 0
    this.latched = true
  }

  /** Engine off at once (driver gone, tank dry); a key held meanwhile must be released first. */
  stop(): void {
    this.on = false
    this.progress = 0
    this.latched = this.held
  }
}

/** Starter flicker, pulses per second: the engine block and the crank dial glow with it. */
const CRANK_PULSE = 9

/** Crank progress as shown, 0 to 1: eases in and out rather than filling at a constant rate. */
export const crankDisplay = (progress: number): number => {
  const p = Math.min(1, Math.max(0, progress))
  return p * p * (3 - 2 * p)
}

/**
 * Glow of a cranking engine, 0 to 1, at `time` seconds: flickers with the starter, brighter as
 * the engine nears catching.
 */
export const crankGlow = (progress: number, time: number): number => {
  const pulse = 0.5 + 0.5 * Math.sin(time * CRANK_PULSE * 2 * Math.PI)
  return progress * (0.6 + 0.4 * pulse)
}
