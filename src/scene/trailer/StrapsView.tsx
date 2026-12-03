import { useEffect, useMemo } from 'react'
import { BoxGeometry, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { StrapPoint } from '@/game/trailer'
import { metal } from '@/scene/vehicle/materials'

/** Flat webbing: width and thickness, in meters; its clearance over the tread. */
const WIDTH = 0.045
const THICKNESS = 0.006
const CLEARANCE = 0.01
/** The two tread straps' arc, from behind the top over to the front, in radians from the top. */
const ARC_FROM = -0.4
const ARC_TO = 1.15
const ARC_PIECES = 7
/** The cross strap joining them, on the tread's top front. */
const CROSS = 0.45
/** The deck anchors, ahead of and behind the tire, in meters. */
const ANCHOR_AHEAD = 0.4
const ANCHOR_BEHIND = 0.3

const Z = new Vector3(0, 0, 1)
const m = new Matrix4()
const q = new Quaternion()
const one = new Vector3(1, 1, 1)
const mid = new Vector3()
const dir = new Vector3()

/** A flat band from `a` to `b`, its broad face across. */
const band = (a: Vector3, b: Vector3, width = WIDTH): BufferGeometry => {
  dir.subVectors(b, a)
  const length = dir.length()
  q.setFromUnitVectors(Z, dir.normalize())
  mid.addVectors(a, b).multiplyScalar(0.5)
  return new BoxGeometry(width, THICKNESS, length).applyMatrix4(m.compose(mid, q, one)).toNonIndexed()
}

/** A point on the tread, `angle` from the top toward the front (-Z), at `x` across the tire. */
const onTread = (r: number, angle: number, x = 0): Vector3 => new Vector3(x, r * Math.cos(angle), -r * Math.sin(angle))

/**
 * One wheel's tie-down, a wheel bonnet centered on the tread, in the wheel's frame (hub at the
 * origin, -Z ahead): two straps along the tread over its top, joined across by a third (blue clips
 * at the crossings), gathered ahead to a leg down to the ratchet on the deck, and behind to a leg
 * down to an anchor.
 */
const tieDown = (s: StrapPoint): { webbing: BufferGeometry[]; clips: BufferGeometry[]; ratchet: BufferGeometry } => {
  const r = s.radius + CLEARANCE
  const spread = s.width * 0.28
  const webbing: BufferGeometry[] = []
  for (const x of [-spread, spread])
    for (let i = 0; i < ARC_PIECES; i++) {
      const a0 = ARC_FROM + ((ARC_TO - ARC_FROM) * i) / ARC_PIECES
      const a1 = ARC_FROM + ((ARC_TO - ARC_FROM) * (i + 1)) / ARC_PIECES
      webbing.push(band(onTread(r, a0, x), onTread(r, a1, x)))
    }
  webbing.push(band(onTread(r + 0.004, CROSS, -spread - 0.03), onTread(r + 0.004, CROSS, spread + 0.03)))
  // Gathered ahead and behind, off the tread, then down to the deck.
  const deckY = -s.radius
  const front = onTread(r + 0.12, ARC_TO + 0.2)
  const back = onTread(r + 0.1, ARC_FROM - 0.25)
  const ahead = new Vector3(0, deckY, -(s.radius + ANCHOR_AHEAD))
  const behind = new Vector3(0, deckY, s.radius + ANCHOR_BEHIND)
  for (const x of [-spread, spread]) webbing.push(band(onTread(r, ARC_TO, x), front), band(onTread(r, ARC_FROM, x), back))
  webbing.push(band(front, ahead), band(back, behind))
  const clips: BufferGeometry[] = []
  for (const x of [-spread, spread])
    clips.push(new BoxGeometry(0.06, 0.018, 0.06).applyMatrix4(m.compose(onTread(r + 0.01, CROSS, x), q.setFromAxisAngle(new Vector3(1, 0, 0), -CROSS), one)).toNonIndexed())
  // The ratchet, low on the front leg.
  dir.subVectors(front, ahead).normalize()
  const ratchet = new BoxGeometry(0.07, 0.04, 0.13)
    .applyMatrix4(m.compose(new Vector3().lerpVectors(ahead, front, 0.25), q.setFromUnitVectors(Z, dir), one))
    .toNonIndexed()
  return { webbing, clips, ratchet }
}

const place = (g: BufferGeometry, s: StrapPoint): BufferGeometry => g.rotateY(s.yaw).translate(s.x, s.y, s.z)

/** Wheel bonnets on every strapped wheel; rebuilt when what is strapped changes. */
export const StrapsView = ({ straps }: { straps: readonly StrapPoint[] }) => {
  const geometry = useMemo(() => {
    if (!straps.length) return null
    const parts = { webbing: [] as BufferGeometry[], clips: [] as BufferGeometry[], ratchets: [] as BufferGeometry[] }
    for (const s of straps) {
      const t = tieDown(s)
      for (const g of t.webbing) parts.webbing.push(place(g, s))
      for (const g of t.clips) parts.clips.push(place(g, s))
      parts.ratchets.push(place(t.ratchet, s))
    }
    const out = { webbing: mergeGeometries(parts.webbing), clips: mergeGeometries(parts.clips), ratchets: mergeGeometries(parts.ratchets) }
    for (const g of [...parts.webbing, ...parts.clips, ...parts.ratchets]) g.dispose()
    return out
  }, [straps])
  const materials = useMemo(() => ({ webbing: metal('#ff7a1a', 0.85), clips: metal('#2f7fd6', 0.5), ratchets: metal('#c9ccd1', 0.35) }), [])
  useEffect(
    () => () => {
      if (geometry) for (const g of Object.values(geometry)) g.dispose()
    },
    [geometry],
  )
  useEffect(
    () => () => {
      for (const mat of Object.values(materials)) mat.dispose()
    },
    [materials],
  )
  if (!geometry) return null
  return (
    <group>
      <mesh geometry={geometry.webbing} material={materials.webbing} />
      <mesh geometry={geometry.clips} material={materials.clips} />
      <mesh geometry={geometry.ratchets} material={materials.ratchets} />
    </group>
  )
}
