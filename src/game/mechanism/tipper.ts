import type { Vec3 } from '@/game/core/math'
import { turnAboutX, type HingeX } from './hinge'
import type { RamSpec } from './ram'
import { Tailgate, type TailgateSpec } from './tailgate'

/**
 * A tipping body (dump bed) on a hinge across its frame's rear, lifted by a ram (see `RamSpec`, `rod` on the bed).
 * `body`: the bed's volumes, indices into the vehicle's `body` (the gate's excluded). Angles in radians, 0 down,
 * `maxAngle` fully tipped. The ram lifts at up to `raiseRate` and lets it down at up to `lowerRate` (rad/s),
 * reaching either at `accel` (rad/s²) and cushioned near both stops.
 */
export interface TipperSpec {
  body: number[]
  hinge: HingeX
  maxAngle: number
  raiseRate: number
  lowerRate: number
  accel: number
  ram: RamSpec
  gate?: TailgateSpec
}

/**
 * The bed's tilt. Needs the engine (the pump): without it, or let go, the valves hold the bed where it is.
 * The gate, if any, swings on its own (see `Tailgate`).
 */
export class Tipper {
  angle = 0
  /** Tilt rate, rad/s, positive raising. */
  rate = 0
  readonly gate: Tailgate | null

  /** `gateLength`: the gate's hinge to its bottom edge, m. */
  constructor(
    readonly spec: TipperSpec,
    gateLength = 1,
  ) {
    this.gate = spec.gate ? new Tailgate(spec.gate, gateLength) : null
  }

  /** Call once per step. `input`: 1 raises, -1 lowers, 0 holds. */
  step(input: number, powered: boolean, dt: number): void {
    const { maxAngle, raiseRate, lowerRate, accel } = this.spec
    const u = powered ? Math.max(-1, Math.min(1, input)) : 0
    const target = u > 0 ? u * raiseRate : u * lowerRate
    const dv = accel * dt
    this.rate += Math.max(-dv, Math.min(dv, target - this.rate))
    // Cushioned stops: no faster than the ramp still stops within what is left.
    this.rate = Math.max(-Math.sqrt(2 * accel * this.angle), Math.min(Math.sqrt(2 * accel * (maxAngle - this.angle)), this.rate))
    this.angle += this.rate * dt
    if (this.angle >= maxAngle || this.angle <= 0) {
      this.angle = Math.max(0, Math.min(maxAngle, this.angle))
      this.rate = 0
    }
  }

  /** Down, at rest, the gate shut. */
  reset(): void {
    this.angle = 0
    this.rate = 0
    this.gate?.reset()
  }
}

/** Where a point of the bed (frame space, bed down) is with the bed tipped `angle`, into `out`. */
export const bedPoint = (spec: TipperSpec, angle: number, p: Vec3, out: Vec3): Vec3 => turnAboutX(spec.hinge, angle, p, out)

/**
 * Where a point of the gate (frame space, bed down, gate shut) is with the bed tipped `bedAngle` and the gate
 * swung `gateAngle` open, into `out`. The gate's own tilt about X is then `bedAngle - gateAngle`.
 */
export const gatePoint = (spec: TipperSpec, bedAngle: number, gateAngle: number, p: Vec3, out: Vec3): Vec3 => {
  // Opening swings the gate's bottom out back (+Z): a negative turn about its hinge.
  turnAboutX(spec.gate!.hinge, -gateAngle, p, out)
  return turnAboutX(spec.hinge, bedAngle, out, out)
}
