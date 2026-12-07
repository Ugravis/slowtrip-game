import type { DrivetrainState } from './drivetrain'
import type { Ignition } from './ignition'

/** Seconds an x-ray takes to show, and to fade out. */
export const XRAY_FADE_IN = 0.15
export const XRAY_FADE_OUT = 0.5
/** Seconds a part stays shown after what triggered it: the engine once it catches, a settings change, the pump. */
export const XRAY_HOLD = 1.5
/** Seconds a crank stays shown after the key is released or the crank failed. */
export const XRAY_CRANK_HOLD = 1

/**
 * How much one mechanical part shows through the body, 0 to 1: rises while something shows it, holds
 * `show`'s seconds, then fades out. Nothing to draw at 0.
 */
export class XrayPulse {
  level = 0
  private hold = 0

  /** Shown for at least `seconds` from now. */
  show(seconds: number): void {
    this.hold = Math.max(this.hold, seconds)
  }

  /** Call once per frame; returns the level. */
  update(dt: number): number {
    this.hold = Math.max(0, this.hold - dt)
    this.level = this.hold > 0 ? Math.min(1, this.level + dt / XRAY_FADE_IN) : Math.max(0, this.level - dt / XRAY_FADE_OUT)
    return this.level
  }
}

/**
 * The engine's x-ray: shown while it cranks, red or not, `XRAY_CRANK_HOLD` after, and `XRAY_HOLD` once it catches or
 * stops.
 */
export class EngineXray extends XrayPulse {
  private wasOn = false

  /** Call once per frame; returns the level. */
  step(dt: number, ignition: Pick<Ignition, 'on' | 'progress' | 'failed'>): number {
    if (ignition.progress > 0 || ignition.failed) this.show(XRAY_CRANK_HOLD)
    if (ignition.on !== this.wasOn) this.show(XRAY_HOLD)
    this.wasOn = ignition.on
    return this.update(dt)
  }
}

/**
 * The driveline's x-rays: the engine while it cranks (and after it catches or fails), the drive parts when
 * the driver changes a setting, each with the parts it works. All-wheel drive: the propshafts, half-shafts,
 * differentials, transfer case and its input shaft. Diff lock: the driven axles' differentials and half-shafts. Low
 * range: the transfer case and its input shaft. Never the gearbox: no setting changes it.
 */
export class DrivelineXray {
  readonly engine = new EngineXray()
  readonly allWheelDrive = new XrayPulse()
  readonly diffLock = new XrayPulse()
  readonly lowRange = new XrayPulse()
  /** Settings last seen (`seen`): copied, not allocated, each frame. */
  private readonly last: DrivetrainState = { allWheelDrive: false, diffLock: false, lowRange: false }
  private seen = false

  /** Call once per frame. `drive`: the settings in effect (null: none yet); the first ones seen show nothing. */
  update(dt: number, ignition: Pick<Ignition, 'on' | 'progress' | 'failed'>, drive: Readonly<DrivetrainState> | null): void {
    if (drive) {
      const last = this.last
      if (this.seen) {
        if (drive.allWheelDrive !== last.allWheelDrive) this.allWheelDrive.show(XRAY_HOLD)
        if (drive.diffLock !== last.diffLock) this.diffLock.show(XRAY_HOLD)
        if (drive.lowRange !== last.lowRange) this.lowRange.show(XRAY_HOLD)
      }
      last.allWheelDrive = drive.allWheelDrive
      last.diffLock = drive.diffLock
      last.lowRange = drive.lowRange
      this.seen = true
    }
    this.engine.step(dt, ignition)
    this.allWheelDrive.update(dt)
    this.diffLock.update(dt)
    this.lowRange.update(dt)
  }

  /** Propshafts' level. */
  get propshafts(): number {
    return this.allWheelDrive.level
  }

  /** An axle's differential and half-shafts' level; `driven`: the axle is (only those lock). */
  axle(driven: boolean): number {
    return Math.max(this.allWheelDrive.level, driven ? this.diffLock.level : 0)
  }

  /** Transfer case's level. */
  get transferCase(): number {
    return Math.max(this.allWheelDrive.level, this.lowRange.level)
  }

  /** Any drive part's level: the drive parts share one look. */
  get drive(): number {
    return Math.max(this.allWheelDrive.level, this.diffLock.level, this.lowRange.level)
  }
}

/** The fuel tanks' x-ray: shown while fuel is pumped in, then `XRAY_HOLD` more. */
export class FuelXray extends XrayPulse {
  private refueled = -1

  /** Call once per frame with the tank's liters pumped in so far (`FuelTank.refueled`). */
  step(dt: number, refueled: number): number {
    if (this.refueled >= 0 && refueled > this.refueled) this.show(XRAY_HOLD)
    this.refueled = refueled
    return this.update(dt)
  }
}
