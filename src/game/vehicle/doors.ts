import type { Vec3 } from '@/game/core/math'

/**
 * A body door the walker swings by hand (a cab door, a tailgate): looks only, no collider, no effect on
 * the drive. Chassis space. The drawn model hangs the door's part on the same hinge: its pivot at `hinge`,
 * turning about `axis`.
 */
export interface VehicleDoorSpec {
  /** Names the door and the model's part that draws it (`door_<id>`). */
  id: string
  /** A point on the hinge line. */
  hinge: Vec3
  /** Unit hinge direction: a positive turn about it (right-hand rule) opens the door. */
  axis: Vec3
  /** Turn when fully open, in rad. */
  openAngle: number
  /** Handle, closed: where the walker reaches for it. */
  handle: Vec3
}

/** Seconds a door takes to swing all the way. */
export const DOOR_SWING_TIME = 0.6

/** `p` turned `angle` rad about the door's hinge, written into `out` (Rodrigues' rotation). */
export const doorPoint = (door: VehicleDoorSpec, angle: number, p: Vec3, out: Vec3): Vec3 => {
  const { hinge: h, axis: k } = door
  const vx = p.x - h.x
  const vy = p.y - h.y
  const vz = p.z - h.z
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const dot = (k.x * vx + k.y * vy + k.z * vz) * (1 - c)
  out.x = h.x + vx * c + (k.y * vz - k.z * vy) * s + k.x * dot
  out.y = h.y + vy * c + (k.z * vx - k.x * vz) * s + k.y * dot
  out.z = h.z + vz * c + (k.x * vy - k.y * vx) * s + k.z * dot
  return out
}

/** The door's turn about its hinge as a quaternion: with `doorPoint` of its center, where a part swinging with it stands. */
export const doorRotation = (door: VehicleDoorSpec, angle: number, out: { x: number; y: number; z: number; w: number }) => {
  const s = Math.sin(angle / 2)
  out.x = door.axis.x * s
  out.y = door.axis.y * s
  out.z = door.axis.z * s
  out.w = Math.cos(angle / 2)
  return out
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t)

/** A vehicle's doors: which ones are opening or shut, and how far each has swung. */
export class DoorSet {
  /** Per door, 0 shut to 1 fully open. */
  private readonly travel: number[]
  private readonly target: boolean[]

  constructor(readonly doors: readonly VehicleDoorSpec[]) {
    this.travel = doors.map(() => 0)
    this.target = doors.map(() => false)
  }

  /** Door `i` heads open, or back shut if it was opening or open. */
  toggle(i: number): void {
    this.target[i] = !this.target[i]
  }

  isOpen(i: number): boolean {
    return this.target[i] === true
  }

  /** Every door moves toward its target, at `DOOR_SWING_TIME` for a full swing. */
  step(dt: number): void {
    const d = dt / DOOR_SWING_TIME
    for (let i = 0; i < this.travel.length; i++) {
      const t = this.travel[i]!
      this.travel[i] = this.target[i] ? Math.min(1, t + d) : Math.max(0, t - d)
    }
  }

  /** Current turn of door `i` about its hinge, in rad, eased at both ends. */
  angle(i: number): number {
    return this.doors[i]!.openAngle * smoothstep(this.travel[i]!)
  }

  /** Where door `i`'s handle is now, written into `out`. */
  handle(i: number, out: Vec3): Vec3 {
    const door = this.doors[i]!
    return doorPoint(door, this.angle(i), door.handle, out)
  }
}

/** The door the driver gets in by: the one whose handle is nearest the driver's hip (chassis XZ), or -1 with none. */
export const driverDoor = (doors: readonly VehicleDoorSpec[], hip: Vec3): number => {
  let best = -1
  let bestDistance = Infinity
  doors.forEach((d, i) => {
    const distance = Math.hypot(d.handle.x - hip.x, d.handle.z - hip.z)
    if (distance < bestDistance) {
      best = i
      bestDistance = distance
    }
  })
  return best
}

/**
 * The fuel filler flap: the drawn model's `flap_fuel` part, its origin on the hinge. The game opens it itself
 * while the tank fills: no collider, no handle.
 */
export interface FuelFlapSpec {
  /** Unit hinge direction: a positive turn about it (right-hand rule) opens the flap. */
  axis: Vec3
  /** Turn when fully open, in rad. */
  openAngle: number
}

/** Seconds the flap stays open once the pumping stops: a pause between two presses doesn't flap it. */
export const FLAP_HOLD = 1.5

/** The fuel flap's swing: open while the tank's pumped total grows, shut `FLAP_HOLD` seconds after it stops. */
export class FuelFlap {
  private travel = 0
  private hold = 0
  private last = Number.NaN

  constructor(readonly spec: FuelFlapSpec) {}

  /** `refueled`: the tank's liters pumped in so far (`FuelTank.refueled`). */
  step(dt: number, refueled: number): void {
    if (refueled > this.last) this.hold = FLAP_HOLD
    this.last = refueled
    this.hold = Math.max(0, this.hold - dt)
    const d = dt / DOOR_SWING_TIME
    this.travel = this.hold > 0 ? Math.min(1, this.travel + d) : Math.max(0, this.travel - d)
  }

  /** Current turn about the hinge, in rad, eased at both ends. */
  angle(): number {
    return this.spec.openAngle * smoothstep(this.travel)
  }
}
