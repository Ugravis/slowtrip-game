import { gridBlock, profileBlock, toWorld, type HeightBlock } from './blocks'
import {
  BLUE,
  CONCRETE,
  EARTH,
  ORANGE,
  YELLOW,
  at,
  grade,
  label,
  lane,
  laneStation,
  rad,
  range,
  title,
  type StationOut,
} from './stationKit'

const RAMP_ANGLES = [10, 20, 30, 40, 45]
const RAMP_HALF_WIDTH = 4
const DESCENT = 20

/** Climb in flights of rising angle up to 45° (100 %), with a landing after each, then a steady descent. */
export const steppedRamp = (x: number): StationOut => {
  const p = lane(x)
  const FLIGHT = 8
  const LANDING = 10
  const TOP = 10
  const profile: [number, number][] = [[0, 0]]
  const labels = [title(p, 'FRONT SLOPE · STEPPED')]
  let s = 0
  let h = 0
  RAMP_ANGLES.forEach((deg, k) => {
    const rise = FLIGHT * Math.tan(rad(deg))
    labels.push(label(p, grade(deg), s + FLIGHT / 2, 0, h + rise / 2 + 0.02, rad(deg), 1))
    s += FLIGHT
    h += rise
    profile.push([s, h])
    s += k === RAMP_ANGLES.length - 1 ? TOP : LANDING
    profile.push([s, h])
  })
  const run = h / Math.tan(rad(DESCENT))
  labels.push(label(p, `−${grade(DESCENT)}`, s + run / 2, 0, h / 2 + 0.02, -rad(DESCENT), 1))
  profile.push([s + run, 0])
  return {
    station: laneStation('ramp-stepped', 'Front slope · stepped', x, RAMP_HALF_WIDTH, s + run),
    blocks: [profileBlock(p, profile, -RAMP_HALF_WIDTH, RAMP_HALF_WIDTH, CONCRETE)],
    labels,
  }
}

/** No landings: the angle grows steadily with distance up to 45° (100 %). Shows where grip or torque gives up. */
export const continuousRamp = (x: number): StationOut => {
  const p = lane(x)
  const LENGTH = 60
  const TOP = 10
  const k = rad(45) / LENGTH
  // Height under a slope whose angle is k·s: ∫ tan(k·s) ds.
  const rise = (s: number) => -Math.log(Math.cos(k * s)) / k
  const profile = range(0, LENGTH, 0.5).map((s): [number, number] => [s, rise(s)])
  const h = rise(LENGTH)
  profile.push([LENGTH + TOP, h])
  const run = h / Math.tan(rad(DESCENT))
  profile.push([LENGTH + TOP + run, 0])
  const labels = [title(p, 'FRONT SLOPE · CONTINUOUS')]
  for (const deg of [10, 20, 30, 40, 45]) {
    const s = (LENGTH * deg) / 45 - 2
    labels.push(label(p, grade(deg), s, 0, rise(s) + 0.05, rad(deg), 1))
  }
  return {
    station: laneStation('ramp-continuous', 'Front slope · continuous', x, RAMP_HALF_WIDTH, LENGTH + TOP + run),
    blocks: [profileBlock(p, profile, -RAMP_HALF_WIDTH, RAMP_HALF_WIDTH, CONCRETE)],
    labels,
  }
}

/** Lateral tilt ramping through long holds from 10° to 45° (100 %), then leveling out. The low edge is on the left. */
export const sideSlope = (x: number): StationOut => {
  const WIDTH = 7
  const HOLD = 20
  const TRANSITION = 8
  const p = lane(x)
  const keys: [number, number][] = [[0, 0]]
  let s = 0
  for (const deg of [10, 20, 30, 40, 45]) {
    s += TRANSITION
    keys.push([s, deg])
    s += HOLD
    keys.push([s, deg])
  }
  s += 20
  keys.push([s, 0])
  const tilt = (si: number) => {
    for (let i = 0; i < keys.length - 1; i++) {
      const [s0, a0] = keys[i]!
      const [s1, a1] = keys[i + 1]!
      if (si <= s1) return rad(a0 + ((a1 - a0) * (si - s0)) / (s1 - s0))
    }
    return 0
  }
  const block = gridBlock(p, range(0, s, 0.5), [-WIDTH / 2, WIDTH / 2], (si, t) => (t + WIDTH / 2) * Math.tan(tilt(si)), BLUE)
  const labels = [title(p, 'SIDE SLOPE')]
  for (let i = 1; i < keys.length - 1; i += 2) {
    const mid = (keys[i]![0] + keys[i + 1]![0]) / 2
    labels.push(label(p, grade(keys[i]![1]), mid, -WIDTH / 2 - 2.8))
  }
  return { station: laneStation('side-slope', 'Side slope', x, WIDTH / 2, s), blocks: [block], labels }
}

/** Trapezoid bump profile. */
const bump = (h: number, ramp: number, top: number): [number, number][] => [[0, 0], [ramp, h], [ramp + top, h], [2 * ramp + top, 0]]

/**
 * Cross-axle bumps staggered left / right by one wheelbase: diagonal wheels lift
 * together. A solid axle tilts as a whole, independent corners soak it up one by one.
 * Then diagonal ridges, which the four wheels climb one after the other.
 */
export const crossAxle = (x: number, wheelBase: number, track: number): StationOut => {
  const p = lane(x)
  const blocks: HeightBlock[] = []
  const labels = [title(p, 'CROSS-AXLE')]
  const COUNT = 12
  let s = 6
  for (const h of [0.25, 0.35, 0.45]) {
    labels.push(label(p, `${Math.round(h * 100)} cm`, s - 3))
    for (let k = 0; k < COUNT; k++) {
      const t = (k % 2 === 0 ? -1 : 1) * (track / 2)
      blocks.push(profileBlock(at(p, s + k * wheelBase), bump(h, 1, 0.6), t - 0.7, t + 0.7, ORANGE))
    }
    s += COUNT * wheelBase + 15
  }
  const yaw = rad(45)
  for (const h of [0.25, 0.35, 0.45]) {
    const ridge = bump(h, 1.5, 1)
    const length = ridge[ridge.length - 1]![0]
    const c = toWorld(p, s + 4, 0)
    blocks.push(profileBlock({ x: c.x + (length / 2) * Math.sin(yaw), z: c.z + (length / 2) * Math.cos(yaw), yaw }, ridge, -5, 5, ORANGE))
    labels.push(label(p, `diagonal ${Math.round(h * 100)} cm`, s - 3))
    s += 20
  }
  return { station: laneStation('cross-axle', 'Cross-axle', x, 4, s), blocks, labels }
}

/** Single steps of rising height, then a staircase up and down. Slow crawling and approach angle. */
export const steps = (x: number): StationOut => {
  const p = lane(x)
  const blocks: HeightBlock[] = []
  const labels = [title(p, 'STEPS')]
  let s = 6
  for (const h of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
    labels.push(label(p, `${Math.round(h * 100)} cm`, s - 3))
    blocks.push(profileBlock(at(p, s), [[0, 0], [0, h], [6, h], [6, 0]], -4, 4, YELLOW))
    s += 18
  }
  const RISE = 0.2
  const TREAD = 2
  const COUNT = 8
  const stairs: [number, number][] = [[0, 0]]
  for (let k = 1; k <= COUNT; k++) stairs.push([(k - 1) * TREAD, k * RISE], [k * TREAD, k * RISE])
  const top = COUNT * TREAD + 4
  stairs.push([top, COUNT * RISE])
  for (let k = COUNT - 1; k > 0; k--) stairs.push([top + (COUNT - 1 - k) * TREAD, k * RISE], [top + (COUNT - k) * TREAD, k * RISE])
  stairs.push([top + (COUNT - 1) * TREAD, 0])
  blocks.push(profileBlock(at(p, s), stairs, -4, 4, YELLOW))
  labels.push(label(p, `stairs ${COUNT}×${RISE * 100} cm`, s - 3))
  return { station: laneStation('steps', 'Steps & stairs', x, 4, s + top + COUNT * TREAD), blocks, labels }
}

/**
 * Raised causeway cut by ditches that grow wider and deeper, three of each size:
 * a giant washboard for suspension travel, pitch and bump stops.
 */
export const ditches = (x: number): StationOut => {
  const p = lane(x)
  const DECK = 1.6
  const RAMP = DECK / Math.tan(rad(12))
  const GAP = 8
  const sizes: [number, number][] = [[4, 0.3], [5, 0.5], [6.5, 0.75], [8, 1], [10, 1.3], [12, 1.6]]
  const labels = [title(p, 'DITCHES')]
  const profile: [number, number][] = [[0, 0], [RAMP, DECK]]
  let s = RAMP + GAP
  profile.push([s, DECK])
  for (const [width, depth] of sizes) {
    labels.push(label(p, `${Math.round(depth * 100)} cm · ${width} m`, s - GAP / 2, 0, DECK + 0.02))
    for (let rep = 0; rep < 3; rep++) {
      for (const u of range(0, width, 0.25).slice(1)) profile.push([s + u, DECK - (depth / 2) * (1 - Math.cos((2 * Math.PI * u) / width))])
      s += width
    }
    s += GAP
    profile.push([s, DECK])
  }
  profile.push([s + RAMP, 0])
  return {
    station: laneStation('ditches', 'Ditches', x, 4, s + RAMP),
    blocks: [profileBlock(p, profile, -4, 4, EARTH)],
    labels,
  }
}

/** Corrugations of rising size: small tight waves that show when damping lets the wheels skip. */
export const washboard = (x: number): StationOut => {
  const p = lane(x)
  const blocks: HeightBlock[] = []
  const labels = [title(p, 'WASHBOARD')]
  let s = 6
  for (const [wavelength, depth] of [[0.5, 0.04], [0.7, 0.06], [1, 0.08], [1.4, 0.12]] as const) {
    const length = Math.round(60 / wavelength) * wavelength
    const wave = (si: number) => (depth / 2) * (1 - Math.cos((2 * Math.PI * si) / wavelength))
    blocks.push(gridBlock(at(p, s), range(0, length, wavelength / 8), [-4, 4], wave, CONCRETE))
    labels.push(label(p, `λ ${wavelength} m · ${Math.round(depth * 100)} cm`, s - 3))
    s += length + 15
  }
  return { station: laneStation('washboard', 'Washboard', x, 4, s), blocks, labels }
}

/** Rounded humps of rising height, spaced for speed: damping and bump stops. */
export const speedHumps = (x: number): StationOut => {
  const p = lane(x)
  const LENGTH = 3.7
  const SPACING = 45
  const heights = [0.08, 0.12, 0.16, 0.2, 0.25, 0.3]
  const blocks: HeightBlock[] = []
  const labels = [title(p, 'SPEED HUMPS')]
  heights.forEach((h, k) => {
    const s0 = 20 + k * SPACING
    const hump = (s: number) => (h / 2) * (1 - Math.cos((2 * Math.PI * s) / LENGTH))
    blocks.push(gridBlock(at(p, s0), range(0, LENGTH, LENGTH / 16), [-4, 4], hump, YELLOW))
    labels.push(label(p, `${Math.round(h * 100)} cm`, s0 - 3))
  })
  return { station: laneStation('speed-humps', 'Speed humps', x, 4, 20 + heights.length * SPACING), blocks, labels }
}

/** Table-top jumps of rising height: kicker, flat deck, gentle landing slope. Bump stops and rebound damping. */
export const jumps = (x: number): StationOut => {
  const p = lane(x)
  const blocks: HeightBlock[] = []
  const labels = [title(p, 'JUMPS')]
  let s = 20
  for (const [h, deck] of [[0.8, 10], [1.2, 12], [1.8, 16]] as const) {
    const up = h / Math.tan(rad(18))
    const down = h / Math.tan(rad(10))
    blocks.push(profileBlock(at(p, s), [[0, 0], [up, h], [up + deck, h], [up + deck + down, 0]], -4, 4, ORANGE))
    labels.push(label(p, `kicker 18° · ${h} m`, s - 4))
    s += up + deck + down + 50
  }
  return { station: laneStation('jumps', 'Jumps', x, 4, s - 40), blocks, labels }
}
