import type { TrackWheel, TrackedSpec } from './vehicleConfig'

/** The drums at the belt's ends: `front` ahead (lower z), `rear` behind, whichever of the sprocket and the idler each is. */
export const trackEnds = (spec: Pick<TrackedSpec, 'sprocket' | 'idler'>): { front: TrackWheel; rear: TrackWheel } =>
  spec.sprocket.z < spec.idler.z ? { front: spec.sprocket, rear: spec.idler } : { front: spec.idler, rear: spec.sprocket }

/** Points on each end drum's arc. */
export const ARC_POINTS = 7

/** Points around one belt loop for `roadWheels` road wheels (see `beltLoop`). */
export const beltPointCount = (roadWheels: number): number => 2 * ARC_POINTS + 2 * roadWheels

/**
 * Center line of one belt around its wheels, in the side's (z, y) plane, chassis space, written into
 * `out` as z, y pairs: from the rear drum's top round its back, forward under the road wheels (`hubs`:
 * their hub heights, front to back, at `roadZ`), round the front drum, and the first point again: the top
 * run, which also closes the texture seam. Driving forward, the belt runs against this order.
 * `radius`: the road wheels'; `half`: half the belt's thickness. Midway between two road wheels, a point
 * on the straight run, raised where either one's stretch touched the ground in between (`touch`: z, y
 * pairs per road wheel, NaN for none): the belt laid over a log rather than through it. `lift` keeps each
 * gap's rise, eased toward its target by `ease` (0 to 1: 1 at once): the touches jump between the probe's
 * facets, the belt glides.
 * Returns the loop's length, in meters, and writes each point's distance along it into `along`.
 */
export const beltLoop = (
  front: TrackWheel,
  rear: TrackWheel,
  roadZ: readonly number[],
  hubs: ArrayLike<number>,
  radius: number,
  half: number,
  out: Float32Array,
  along: Float32Array,
  touch?: ArrayLike<number>,
  lift?: Float32Array,
  ease = 1,
): number => {
  let n = 0
  const put = (z: number, y: number): void => {
    out[n * 2] = z
    out[n * 2 + 1] = y
    n++
  }
  // Angles in the (z, y) plane from +z (rearward): the rear drum from its top round its back to its bottom.
  for (let k = 0; k < ARC_POINTS; k++) {
    const a = Math.PI / 2 - (Math.PI * k) / (ARC_POINTS - 1)
    const r = rear.radius + half
    put(rear.z + r * Math.cos(a), rear.y + r * Math.sin(a))
  }
  for (let i = roadZ.length - 1; i >= 0; i--) {
    const z1 = roadZ[i]!
    const y1 = hubs[i]! - radius - half
    put(z1, y1)
    if (i === 0) break
    // The gap ahead, at its middle: on the straight run, or over the highest touch above it there.
    const z0 = roadZ[i - 1]!
    const y0 = hubs[i - 1]! - radius - half
    const zm = (z0 + z1) / 2
    const ym = (y0 + y1) / 2
    let rise = 0
    if (touch)
      for (const k of [i - 1, i]) {
        const tz = touch[k * 2]!
        if (!(tz > z0 && tz < z1)) continue
        const ty = touch[k * 2 + 1]! + half
        // The belt run straight over the touch, read at the middle.
        const y = tz < zm ? ty + ((zm - tz) / (z1 - tz)) * (y1 - ty) : y0 + ((zm - z0) / (tz - z0)) * (ty - y0)
        rise = Math.max(rise, y - ym)
      }
    let gy = ym + rise
    if (lift) {
      const g = i - 1
      lift[g]! += (rise - lift[g]!) * ease
      gy = ym + lift[g]!
    }
    const gz = zm
    put(gz, gy)
  }
  // The front drum from its bottom round its front to its top.
  for (let k = 0; k < ARC_POINTS; k++) {
    const a = -Math.PI / 2 - (Math.PI * k) / (ARC_POINTS - 1)
    const r = front.radius + half
    put(front.z + r * Math.cos(a), front.y + r * Math.sin(a))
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
