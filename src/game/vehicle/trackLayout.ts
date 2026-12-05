import type { TrackWheel } from './vehicleConfig'

/** Points on each of the sprocket's and the idler's arcs. */
export const ARC_POINTS = 7

/** Points around one belt loop for `roadWheels` road wheels (see `beltLoop`). */
export const beltPointCount = (roadWheels: number): number => 2 * ARC_POINTS + 2 * roadWheels

/**
 * Center line of one belt around its wheels, in the side's (z, y) plane, chassis space, written into
 * `out` as z, y pairs: from the sprocket's top round its back, forward under the road wheels (`hubs`:
 * their hub heights, front to back, at `roadZ`), round the idler, and the first point again: the top
 * run, which also closes the texture seam. Driving forward, the belt runs against this order.
 * `radius`: the road wheels'; `half`: half the belt's thickness. Between two road wheels, a point on the
 * straight run, or over the ground either one's stretch touched there if higher (`touch`: z, y pairs per
 * road wheel, NaN for none): the belt lies over a log rather than through it.
 * Returns the loop's length, in meters, and writes each point's distance along it into `along`.
 */
export const beltLoop = (
  idler: TrackWheel,
  sprocket: TrackWheel,
  roadZ: readonly number[],
  hubs: ArrayLike<number>,
  radius: number,
  half: number,
  out: Float32Array,
  along: Float32Array,
  touch?: ArrayLike<number>,
): number => {
  let n = 0
  const put = (z: number, y: number): void => {
    out[n * 2] = z
    out[n * 2 + 1] = y
    n++
  }
  // Angles in the (z, y) plane from +z (rearward): the sprocket from its top round its back to its bottom.
  for (let k = 0; k < ARC_POINTS; k++) {
    const a = Math.PI / 2 - (Math.PI * k) / (ARC_POINTS - 1)
    const r = sprocket.radius + half
    put(sprocket.z + r * Math.cos(a), sprocket.y + r * Math.sin(a))
  }
  for (let i = roadZ.length - 1; i >= 0; i--) {
    const z1 = roadZ[i]!
    const y1 = hubs[i]! - radius - half
    put(z1, y1)
    if (i === 0) break
    // The gap ahead: the straight run's middle, or the highest touch above it.
    const z0 = roadZ[i - 1]!
    const y0 = hubs[i - 1]! - radius - half
    let gz = (z0 + z1) / 2
    let gy = (y0 + y1) / 2
    let lift = 0
    if (touch)
      for (const k of [i - 1, i]) {
        const tz = touch[k * 2]!
        if (!(tz > z0 && tz < z1)) continue
        const ty = touch[k * 2 + 1]! + half
        const above = ty - (y0 + ((tz - z0) / (z1 - z0)) * (y1 - y0))
        if (above > lift) {
          lift = above
          gz = tz
          gy = ty
        }
      }
    put(gz, gy)
  }
  // The idler from its bottom round its front to its top.
  for (let k = 0; k < ARC_POINTS; k++) {
    const a = -Math.PI / 2 - (Math.PI * k) / (ARC_POINTS - 1)
    const r = idler.radius + half
    put(idler.z + r * Math.cos(a), idler.y + r * Math.sin(a))
  }
  put(out[0]!, out[1]!)
  let length = 0
  along[0] = 0
  for (let i = 1; i < n; i++) {
    length += Math.hypot(out[i * 2]! - out[i * 2 - 2]!, out[i * 2 + 1]! - out[i * 2 - 1]!)
    along[i] = length
  }
  return length
}
