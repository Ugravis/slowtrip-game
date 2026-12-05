import { clamp } from '@/game/core/math'

/**
 * Damage is counted in points: a hit costs every vehicle the same, and each vehicle holds its own
 * capacity (`VehicleSpec.damageCapacity`), this one when it has none.
 */
export const DEFAULT_CAPACITY = 1000
/**
 * Damage points per J/kg of crash energy. The energy is what a hard part (body panels, axle
 * housings) had to lose against the static world beyond a scrape, per kg of that part: it only
 * depends on the approach speed. Small hits are softened (see `SMALL_HIT_ENERGY`) and big ones
 * capped (`MAX_HIT`): head-on into a wall about 40 points at 6 m/s, 190 at 9 m/s, 270 at 12 m/s; a
 * glancing rock hit at 9 m/s about 40. Knocks add their own (`KNOCK`).
 */
export const DAMAGE_PER_ENERGY = 20
/**
 * Crash energy, in J/kg, around which hits are softened: one this size counts half, much bigger
 * ones nearly in full (`energy² / (energy + SMALL_HIT_ENERGY)`). Knocks are cheap, crashes are not.
 */
export const SMALL_HIT_ENERGY = 4
/**
 * Knocks: a hard part meeting anything static (rock, ledge, block, wall, the ground itself), crash
 * or not, counted from its approach speed (m/s): nothing under `speed`, then `perSpeed` points per
 * m/s, at most `max`. Once per contact. Crawling through rocks drops the body onto them at up to
 * about 2 m/s: that costs nothing; a rock garden taken fast does.
 */
export const KNOCK = { speed: 2, perSpeed: 15, max: 50 } as const
/** Seconds after a (re)spawn during which nothing counts: the drop onto the wheels. */
export const SETTLE_TIME = 3
/**
 * A hit that would break the engine leaves it one point short instead: one last chance to reach
 * the workshop. From there only a real hit, `BREAKING_HIT` points or more, breaks it (knocks never
 * do), and not within `LAST_CHANCE_TIME` seconds of reaching it: one accident lands several hits
 * over a few steps (body, then bump stops), and the first must not be undone by the next.
 */
export const LAST_CHANCE_POINTS = 1
export const BREAKING_HIT = 60
export const LAST_CHANCE_TIME = 1
/**
 * Most one hit can cost, in points: hits ease toward it (see `VehicleDamage.add`), so a big crash
 * hurts but never wrecks a vehicle at once.
 */
export const MAX_HIT = 300
/**
 * Bump stop approach speed, in m/s, below which bottoming out costs nothing: only abuse counts, a
 * landing from about 1.2 m or more (a 2 m drop costs about 70 to 130 points, 3 m about 170 to
 * 220). Measured differently by each suspension (the solid axle's is the body against the light
 * axle, which bounces), hence its own threshold and slope (points per m/s).
 */
export const BOTTOM_OUT = {
  independent: { speed: 4.5, perSpeed: 60 },
  solidAxle: { speed: 6, perSpeed: 30 },
  // Short-travel road wheel arms under a heavy hull: slamming them takes a hard landing.
  tracked: { speed: 5, perSpeed: 40 },
} as const
/** From this share on, the engine loses power and stalls now and then. */
export const FAILING_DAMAGE = 0.8
/** Engine power left just before it breaks (eases down from 1 at `FAILING_DAMAGE`). */
const MIN_POWER = 0.5
/** Stalls per second while running, at `FAILING_DAMAGE` and just before the engine breaks. */
const STALL_RATE_LOW = 1 / 90
const STALL_RATE_HIGH = 1 / 10
/** Seconds after the engine starts during which it does not stall: the driver gets to move. */
const STALL_GRACE = 2

/**
 * Wear of one vehicle, 0 (intact) to 1 (engine broken). Hits add to it; past `FAILING_DAMAGE` the
 * engine loses power and stalls more and more often; at 1 it never starts again until repaired.
 * Plain TS, stepped with the physics.
 */
export class VehicleDamage {
  /** 0 to 1. */
  level = 0
  /** Seconds the engine has been running without a stall. */
  private runTime = 0
  /** Still on the bump stops since the last bottoming out that counted: one hit per landing. */
  private bottomed = false
  /** Seconds left before hits count again (see `settle`). */
  private settleTime = 0
  /** Seconds since the last chance was reached (see `LAST_CHANCE_TIME`). */
  private lastChanceAge = 0
  /** Still touching since the last knock that counted. */
  private knocked = false
  /** Hits counted so far, and the points the last one cost: the HUD flashes a message on each. */
  hits = 0
  lastHit = 0

  /** `capacity`: damage points the vehicle takes before its engine breaks. */
  constructor(readonly capacity = DEFAULT_CAPACITY) {}

  /** Level a breaking hit leaves the vehicle at: `LAST_CHANCE_POINTS` short of its capacity. */
  get lastChanceLevel(): number {
    return 1 - LAST_CHANCE_POINTS / this.capacity
  }

  /** Damage taken, in points. */
  get points(): number {
    return this.level * this.capacity
  }

  get broken(): boolean {
    return this.level >= 1
  }

  /** Engine power multiplier, 1 below `FAILING_DAMAGE`, down to `MIN_POWER` near breaking. */
  get power(): number {
    const k = clamp((this.level - FAILING_DAMAGE) / (1 - FAILING_DAMAGE), 0, 1)
    return 1 - (1 - MIN_POWER) * k
  }

  /** Stalls per second while running, 0 below `FAILING_DAMAGE`; grows geometrically to the breaking point. */
  get stallRate(): number {
    if (this.level < FAILING_DAMAGE) return 0
    const k = clamp((this.level - FAILING_DAMAGE) / (1 - FAILING_DAMAGE), 0, 1)
    return STALL_RATE_LOW * Math.pow(STALL_RATE_HIGH / STALL_RATE_LOW, k)
  }

  /** The vehicle was just dropped into place: hits do not count for `SETTLE_TIME`. */
  settle(): void {
    this.settleTime = SETTLE_TIME
  }

  /** Call once per physics step, before the hits. */
  tick(dt: number): void {
    this.settleTime = Math.max(0, this.settleTime - dt)
    this.lastChanceAge += dt
  }

  /** Adds the damage of `energy` J/kg of crash energy. */
  hit(energy: number): void {
    if (energy > 0) this.add(((energy * energy) / (energy + SMALL_HIT_ENERGY)) * DAMAGE_PER_ENERGY)
  }

  /**
   * Bottoming out at `speed` m/s onto the bump stops this step (0: none). Counted once per landing,
   * at its first step past the threshold.
   */
  bottomOut(speed: number, kind: keyof typeof BOTTOM_OUT): void {
    const { speed: threshold, perSpeed } = BOTTOM_OUT[kind]
    if (speed <= threshold) {
      this.bottomed = false
      return
    }
    if (this.bottomed) return
    this.bottomed = true
    this.add((speed - threshold) * perSpeed)
  }

  /** A hard part's approach onto the world at `speed` m/s this step (see `KNOCK`). */
  knock(speed: number): void {
    if (speed <= KNOCK.speed) {
      this.knocked = false
      return
    }
    if (this.knocked) return
    this.knocked = true
    this.add(Math.min(KNOCK.max, (speed - KNOCK.speed) * KNOCK.perSpeed))
  }

  /** Adds a raw hit of `points`, eased toward `MAX_HIT`. */
  private add(points: number): void {
    if (this.settleTime > 0) return
    const eased = MAX_HIT * (1 - Math.exp(-points / MAX_HIT))
    const before = this.level
    const after = this.level + eased / this.capacity
    // Breaking takes a real hit from the last-chance level: a vehicle short of it, or hit lightly, stops there.
    const lastChance = this.lastChanceLevel
    const breaks = after >= 1 && before >= lastChance && eased >= BREAKING_HIT && this.lastChanceAge >= LAST_CHANCE_TIME
    if (!breaks && after >= lastChance && before < lastChance) this.lastChanceAge = 0
    this.level = breaks ? 1 : Math.min(after, Math.max(before, lastChance))
    this.lastHit = (this.level - before) * this.capacity
    this.hits++
  }

  /**
   * One step of a running (or not) engine: returns true when it stalls now. `roll`: uniform
   * random number in [0, 1), drawn by the caller.
   */
  stalls(running: boolean, dt: number, roll: number): boolean {
    if (!running) {
      this.runTime = 0
      return false
    }
    this.runTime += dt
    if (this.runTime < STALL_GRACE) return false
    if (roll >= 1 - Math.exp(-this.stallRate * dt)) return false
    this.runTime = 0
    return true
  }

  /** Back to intact. */
  repair(): void {
    this.level = 0
  }

  /** Debug: sets the level. */
  setShare(share: number): void {
    this.level = clamp(share, 0, 1)
  }
}
