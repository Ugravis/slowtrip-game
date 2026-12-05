import type { Vec3 } from '@/game/core/math'
import type { BodyVolume } from './vehicleConfig'

/**
 * Driver's station, chassis space (forward -Z, +X right). Left-hand drive: the seat sits left of
 * the center line, the steering column in line with it.
 */
export interface CockpitSpec {
  /** Seat H-point: the driver's hip joints' midpoint. */
  hip: Vec3
  /** Seat back angle from vertical, in radians: a race seat lies back, a truck seat stands up. */
  recline: number
  /** Floor under the heels, ahead of the pedals: height and position along the chassis. */
  heel: { y: number; z: number }
  wheel: SteeringWheelSpec
}

export interface SteeringWheelSpec {
  /** Hub center, chassis space. */
  center: Vec3
  /** Rim radius (center of the rim tube), in meters. */
  radius: number
  /** Wheel plane angle from vertical, in radians, its top away from the driver: a car's stands up, a truck's lies flatter. */
  tilt: number
  /** Overall steering ratio: steering wheel angle over the lead road wheel's angle. */
  ratio: number
}

/** Seated 1.80 m mannequin, the walker's size (see `HumanSilhouette`). */
export const BODY = {
  thigh: 0.44,
  shank: 0.42,
  /** Ankle joint above the heel. */
  ankle: 0.08,
  /** Hip joints apart from the H-point. */
  hipHalfWidth: 0.09,
  /** Hip to the shoulder line's center, along the seat back. */
  torso: 0.52,
  shoulderHalfWidth: 0.19,
  /** Shoulder joints below the shoulder line's center. */
  shoulderDrop: 0.03,
  upperArm: 0.3,
  /** Elbow to the grip (forearm and half the hand). */
  forearm: 0.34,
  /** Head's turning point above the shoulder line, upright whatever the recline. */
  neck: 0.08,
  /** Feet apart from the seat's center line: the right one on the throttle, the left one by the brake. */
  rightFoot: 0.09,
  leftFoot: -0.12,
} as const

/** Eyes from the neck pivot, in the head's frame (forward -Z), the head upright and facing ahead. */
export const EYE_FROM_NECK: Readonly<Vec3> = { x: 0, y: 0.12, z: -0.09 }

/** Hands at a quarter to three, sliding on the rim past this turn: no hand-over-hand. */
export const GRIP_FOLLOW = 0.7

/** Steering wheel angle for the lead axle's angle, in radians, positive clockwise as the driver sees it (right turn). */
export const steeringWheelAngle = (wheel: SteeringWheelSpec, leadAngle: number): number => leadAngle * wheel.ratio

/** Neck pivot (head's turning point), chassis space. */
export const neckPivot = (c: CockpitSpec, out: Vec3): Vec3 => {
  out.x = c.hip.x
  out.y = c.hip.y + BODY.torso * Math.cos(c.recline) + BODY.neck
  out.z = c.hip.z + BODY.torso * Math.sin(c.recline)
  return out
}

/** Driver's side of the cab, chassis X: the left face of the body volume around the eyes. */
export const cockpitWindowX = (c: CockpitSpec, body: readonly BodyVolume[]): number => {
  const e = cockpitEye(c)
  const cab = body.find(
    (v) => Math.abs(e.x - v.center.x) <= v.halfExtents.x && Math.abs(e.y - v.center.y) <= v.halfExtents.y && Math.abs(e.z - v.center.z) <= v.halfExtents.z,
  )
  return cab ? cab.center.x - cab.halfExtents.x : c.hip.x - 0.4
}

/** Seat part: a box, chassis space, its height tipped back by `tilt` (radians, rotation about X). */
export interface SeatBox {
  center: Vec3
  size: Vec3
  tilt: number
}

const SEAT_WIDTH = 0.5
/** Cushion top under the H-point (the mannequin's seat bones) and its thickness, length ahead and behind the H-point. */
const CUSHION = { drop: 0.1, thick: 0.1, ahead: 0.36, behind: 0.14 }
/** Seat back: behind the torso's back, from the cushion to above the shoulders. */
const BACK = { gap: 0.11, thick: 0.09, below: 0.02, above: 0.12 }

/** Cushion, seat back, and the base under the cushion down to the floor. */
export const seatBoxes = (c: CockpitSpec): SeatBox[] => {
  const top = c.hip.y - CUSHION.drop
  const length = CUSHION.ahead + CUSHION.behind
  const cushion: SeatBox = {
    center: { x: c.hip.x, y: top - CUSHION.thick / 2, z: c.hip.z + (CUSHION.behind - CUSHION.ahead) / 2 },
    size: { x: SEAT_WIDTH, y: CUSHION.thick, z: length },
    tilt: 0,
  }
  // Seat back: its length up the recline, set back from the torso's center line.
  const height = BODY.torso + BACK.above + BACK.below
  const along = height / 2 - BACK.below
  const off = BACK.gap + BACK.thick / 2
  const sr = Math.sin(c.recline)
  const cr = Math.cos(c.recline)
  const back: SeatBox = {
    center: { x: c.hip.x, y: c.hip.y + along * cr - off * sr, z: c.hip.z + along * sr + off * cr },
    size: { x: SEAT_WIDTH, y: height, z: BACK.thick },
    tilt: c.recline,
  }
  const baseTop = top - CUSHION.thick
  const baseHeight = baseTop - c.heel.y
  if (baseHeight < 0.03) return [cushion, back]
  const base: SeatBox = {
    center: { x: c.hip.x, y: c.heel.y + baseHeight / 2, z: cushion.center.z + 0.04 },
    size: { x: SEAT_WIDTH * 0.8, y: baseHeight, z: length * 0.7 },
    tilt: 0,
  }
  return [cushion, back, base]
}

/** Eyes with the head facing ahead, chassis space. */
export const cockpitEye = (c: CockpitSpec): Vec3 => {
  const n = neckPivot(c, { x: 0, y: 0, z: 0 })
  return { x: n.x + EYE_FROM_NECK.x, y: n.y + EYE_FROM_NECK.y, z: n.z + EYE_FROM_NECK.z }
}

/**
 * Point of the rim, chassis space, at angle `a` around it (0 at three o'clock, positive counterclockwise
 * as the driver sees it) for the wheel turned by `turn` (see `steeringWheelAngle`).
 */
export const rimPoint = (w: SteeringWheelSpec, a: number, turn: number, out: Vec3): Vec3 => {
  // Wheel plane: x across, then "up" leaning forward (-Z) by `tilt`; it faces the driver, up and back.
  const u = Math.cos(a - turn) * w.radius
  const v = Math.sin(a - turn) * w.radius
  out.x = w.center.x + u
  out.y = w.center.y + v * Math.cos(w.tilt)
  out.z = w.center.z - v * Math.sin(w.tilt)
  return out
}

/** Joint positions of the seated driver, chassis space; [left, right] pairs. */
export interface DriverPose {
  hip: [Vec3, Vec3]
  knee: [Vec3, Vec3]
  ankle: [Vec3, Vec3]
  toe: [Vec3, Vec3]
  shoulderCenter: Vec3
  shoulder: [Vec3, Vec3]
  elbow: [Vec3, Vec3]
  grip: [Vec3, Vec3]
  neck: Vec3
}

const v3 = (): Vec3 => ({ x: 0, y: 0, z: 0 })
const pair = (): [Vec3, Vec3] => [v3(), v3()]

export const createDriverPose = (): DriverPose => ({
  hip: pair(),
  knee: pair(),
  ankle: pair(),
  toe: pair(),
  shoulderCenter: v3(),
  shoulder: pair(),
  elbow: pair(),
  grip: pair(),
  neck: v3(),
})

/** Knees bend up and a little out; elbows down and out. */
const KNEE_POLE: Vec3 = { x: 0.15, y: 1, z: -0.3 }
const ELBOW_POLE: Vec3 = { x: 0.6, y: -1, z: 0.2 }
const pole = v3()

/**
 * Two-bone reach from `root` toward `target` (bones `a` then `b`), bending toward `poleDir`: writes the
 * middle joint into `mid` and the end, `target` or as near as the bones reach, into `end`.
 */
export const solveTwoBone = (root: Vec3, target: Vec3, a: number, b: number, poleDir: Vec3, mid: Vec3, end: Vec3): void => {
  let dx = target.x - root.x
  let dy = target.y - root.y
  let dz = target.z - root.z
  const raw = Math.hypot(dx, dy, dz) || 1e-6
  dx /= raw
  dy /= raw
  dz /= raw
  const d = Math.min(Math.max(raw, Math.abs(a - b) + 1e-4), a + b - 1e-4)
  // Distance along the reach to the middle joint, and its offset off the line (law of cosines).
  const along = (a * a - b * b + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(a * a - along * along, 0))
  // Bend direction: the pole with its part along the reach removed.
  const k = poleDir.x * dx + poleDir.y * dy + poleDir.z * dz
  let px = poleDir.x - k * dx
  let py = poleDir.y - k * dy
  let pz = poleDir.z - k * dz
  const pl = Math.hypot(px, py, pz) || 1
  px /= pl
  py /= pl
  pz /= pl
  mid.x = root.x + dx * along + px * off
  mid.y = root.y + dy * along + py * off
  mid.z = root.z + dz * along + pz * off
  end.x = root.x + dx * d
  end.y = root.y + dy * d
  end.z = root.z + dz * d
}

/** Seats the driver: legs to the pedals, hands on the rim of the wheel turned by `turn` (see `steeringWheelAngle`). */
export const updateDriverPose = (c: CockpitSpec, turn: number, p: DriverPose): DriverPose => {
  const sr = Math.sin(c.recline)
  const cr = Math.cos(c.recline)
  const sc = p.shoulderCenter
  sc.x = c.hip.x
  sc.y = c.hip.y + BODY.torso * cr
  sc.z = c.hip.z + BODY.torso * sr
  neckPivot(c, p.neck)
  const hold = Math.min(Math.max(turn, -GRIP_FOLLOW), GRIP_FOLLOW)
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1
    const hip = p.hip[i]!
    hip.x = c.hip.x + side * BODY.hipHalfWidth
    hip.y = c.hip.y
    hip.z = c.hip.z
    // Ankle over the heel point; the foot rests on the pedal, toes up.
    const target = p.ankle[i]!
    target.x = c.hip.x + (side < 0 ? BODY.leftFoot : BODY.rightFoot)
    target.y = c.heel.y + BODY.ankle
    target.z = c.heel.z
    pole.x = KNEE_POLE.x * side
    pole.y = KNEE_POLE.y
    pole.z = KNEE_POLE.z
    solveTwoBone(hip, target, BODY.thigh, BODY.shank, pole, p.knee[i]!, p.ankle[i]!)
    const toe = p.toe[i]!
    toe.x = p.ankle[i]!.x
    toe.y = p.ankle[i]!.y + 0.06
    toe.z = p.ankle[i]!.z - 0.2

    const sh = p.shoulder[i]!
    sh.x = sc.x + side * BODY.shoulderHalfWidth
    sh.y = sc.y - BODY.shoulderDrop
    sh.z = sc.z
    // Left hand at nine o'clock, right at three, following the wheel's turn up to `GRIP_FOLLOW`.
    rimPoint(c.wheel, (side < 0 ? Math.PI : 0) + 0.15 * side, hold, p.grip[i]!)
    pole.x = ELBOW_POLE.x * side
    pole.y = ELBOW_POLE.y
    pole.z = ELBOW_POLE.z
    solveTwoBone(sh, p.grip[i]!, BODY.upperArm, BODY.forearm, pole, p.elbow[i]!, p.grip[i]!)
  }
  return p
}
