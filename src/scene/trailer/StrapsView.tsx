import { useEffect, useMemo } from 'react'
import { BoxGeometry, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { StrapPoint } from '@/game/trailer'
import { metal } from '@/scene/vehicle/materials'

/** Flat webbing: width and thickness, in meters; its clearance over the tread. */
const WIDTH = 0.05
const THICKNESS = 0.006
const CLEARANCE = 0.01
/** Where the cross strap sits on the tread, from the top toward the front, in radians. */
const CROSS = Math.PI / 4
/** The tread strap's arc, from the top over the front. */
const ARC_FROM = -0.15
const ARC_TO = Math.PI / 2.4
const ARC_PIECES = 6
/** The anchors on the deck, ahead of the tire's front, in meters. */
const ANCHOR_AHEAD = 0.35
const ANCHOR_OUT = 0.08

const Z = new Vector3(0, 0, 1)
const m = new Matrix4()
const q = new Quaternion()
const one = new Vector3(1, 1, 1)
const mid = new Vector3()
const dir = new Vector3()

/** A flat band from `a` to `b`, its broad face across (`wide` along its own X before turning). */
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
 * One wheel's tie-down, in the wheel's frame (hub at the origin, -Z ahead): a strap along the tread
 * over its top front, crossed by one across it, whose two ends run down to the deck ahead of the
 * tire, the ratchet on the outer one. `outer`: the side (±1) away from the trailer's middle.
 */
const tieDown = (s: StrapPoint, outer: number): { webbing: BufferGeometry[]; hardware: BufferGeometry[] } => {
  const r = s.radius + CLEARANCE
  const half = s.width / 2 + 0.02
  const webbing: BufferGeometry[] = []
  // Along the tread.
  for (let i = 0; i < ARC_PIECES; i++) {
    const a0 = ARC_FROM + ((ARC_TO - ARC_FROM) * i) / ARC_PIECES
    const a1 = ARC_FROM + ((ARC_TO - ARC_FROM) * (i + 1)) / ARC_PIECES
    webbing.push(band(onTread(r, a0), onTread(r, a1)))
  }
  // Across it, a little proud of the sidewalls.
  const inner = onTread(r, CROSS, -outer * half)
  const outside = onTread(r, CROSS, outer * half)
  webbing.push(band(inner, outside, WIDTH))
  // Down to the deck ahead of the tire, both sides.
  const deckY = -s.radius
  const ahead = -(s.radius + ANCHOR_AHEAD)
  const anchorIn = new Vector3(-outer * (half + ANCHOR_OUT), deckY, ahead)
  const anchorOut = new Vector3(outer * (half + ANCHOR_OUT), deckY, ahead)
  webbing.push(band(inner, anchorIn), band(outside, anchorOut))
  // The clips holding the cross strap on the tread one, and the ratchet low on the outer leg.
  const hardware: BufferGeometry[] = []
  for (const x of [-0.06, 0.06]) {
    const p = onTread(r + 0.008, CROSS, x * outer)
    hardware.push(new BoxGeometry(0.035, 0.02, 0.06).applyMatrix4(m.compose(p, q.setFromAxisAngle(new Vector3(1, 0, 0), -CROSS), one)).toNonIndexed())
  }
  const ratchet = new Vector3().lerpVectors(anchorOut, outside, 0.2)
  dir.subVectors(outside, anchorOut).normalize()
  hardware.push(new BoxGeometry(0.06, 0.04, 0.12).applyMatrix4(m.compose(ratchet, q.setFromUnitVectors(Z, dir), one)).toNonIndexed())
  return { webbing, hardware }
}

const place = (g: BufferGeometry, s: StrapPoint): BufferGeometry => g.rotateY(s.yaw).translate(s.x, s.y, s.z)

/** Ratchet straps on every strapped wheel; rebuilt when what is strapped changes. */
export const StrapsView = ({ straps }: { straps: readonly StrapPoint[] }) => {
  const geometry = useMemo(() => {
    if (!straps.length) return null
    const webbing: BufferGeometry[] = []
    const hardware: BufferGeometry[] = []
    for (const s of straps) {
      // Outward in the wheel's own frame: its side of the trailer, turned with the vehicle's heading.
      const outer = Math.sign(s.x || 1) * (Math.cos(s.yaw) >= 0 ? 1 : -1)
      const t = tieDown(s, outer)
      for (const g of t.webbing) webbing.push(place(g, s))
      for (const g of t.hardware) hardware.push(place(g, s))
    }
    const out = { webbing: mergeGeometries(webbing), hardware: mergeGeometries(hardware) }
    for (const g of [...webbing, ...hardware]) g.dispose()
    return out
  }, [straps])
  const materials = useMemo(() => ({ webbing: metal('#ff7a1a', 0.85), hardware: metal('#2f7fd6', 0.5) }), [])
  useEffect(
    () => () => {
      geometry?.webbing.dispose()
      geometry?.hardware.dispose()
    },
    [geometry],
  )
  useEffect(
    () => () => {
      materials.webbing.dispose()
      materials.hardware.dispose()
    },
    [materials],
  )
  if (!geometry) return null
  return (
    <group>
      <mesh geometry={geometry.webbing} material={materials.webbing} />
      <mesh geometry={geometry.hardware} material={materials.hardware} />
    </group>
  )
}
