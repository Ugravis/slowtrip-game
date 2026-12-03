import { useEffect, useMemo } from 'react'
import { BoxGeometry, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { StrapPoint } from '@/game/trailer'
import { metal } from '@/scene/vehicle/materials'

/** Flat webbing: width and thickness, in meters; its clearance over the tread. */
const WIDTH = 0.06
const THICKNESS = 0.006
const CLEARANCE = 0.012
/** Pieces of the arc over the tire. */
const ARC_PIECES = 10
/** The anchor block each leg ends in, on the deck. */
const ANCHOR = { x: 0.08, y: 0.04, z: 0.06 }

const Z = new Vector3(0, 0, 1)
const m = new Matrix4()
const q = new Quaternion()
const one = new Vector3(1, 1, 1)
const mid = new Vector3()
const dir = new Vector3()

/** A flat band from `a` to `b` (both in the wheel's YZ plane), its broad face across the tire. */
const band = (a: Vector3, b: Vector3): BufferGeometry => {
  dir.subVectors(b, a)
  const length = dir.length()
  q.setFromUnitVectors(Z, dir.normalize())
  mid.addVectors(a, b).multiplyScalar(0.5)
  return new BoxGeometry(WIDTH, THICKNESS, length).applyMatrix4(m.compose(mid, q, one)).toNonIndexed()
}

/**
 * One wheel's strap, in the wheel's frame (hub at the origin, -Z ahead), centered on the tread: over
 * the tire from its back to its front, each leg straight down to the deck under it.
 */
const tieDown = (s: StrapPoint): { webbing: BufferGeometry[]; anchors: BufferGeometry[] } => {
  const r = s.radius + CLEARANCE
  const webbing: BufferGeometry[] = []
  // Angle from the front (-Z) over the top to the back (+Z).
  const at = (a: number) => new Vector3(0, r * Math.sin(a), -r * Math.cos(a))
  for (let i = 0; i < ARC_PIECES; i++) webbing.push(band(at((Math.PI * i) / ARC_PIECES), at((Math.PI * (i + 1)) / ARC_PIECES)))
  const anchors: BufferGeometry[] = []
  for (const [side, drop] of [
    [-1, s.drop[0]],
    [1, s.drop[1]],
  ] as const) {
    const top = new Vector3(0, 0, side * r)
    const foot = new Vector3(0, -drop, side * r)
    webbing.push(band(top, foot))
    anchors.push(new BoxGeometry(ANCHOR.x, ANCHOR.y, ANCHOR.z).translate(0, -drop + ANCHOR.y / 2, side * (r + ANCHOR.z / 2)).toNonIndexed())
  }
  return { webbing, anchors }
}

const place = (g: BufferGeometry, s: StrapPoint): BufferGeometry => g.rotateY(s.yaw).translate(s.x, s.y, s.z)

/** Ratchet straps over every strapped wheel; rebuilt when what is strapped changes. */
export const StrapsView = ({ straps }: { straps: readonly StrapPoint[] }) => {
  const geometry = useMemo(() => {
    if (!straps.length) return null
    const webbing: BufferGeometry[] = []
    const anchors: BufferGeometry[] = []
    for (const s of straps) {
      const t = tieDown(s)
      for (const g of t.webbing) webbing.push(place(g, s))
      for (const g of t.anchors) anchors.push(place(g, s))
    }
    const out = { webbing: mergeGeometries(webbing), anchors: mergeGeometries(anchors) }
    for (const g of [...webbing, ...anchors]) g.dispose()
    return out
  }, [straps])
  const materials = useMemo(() => ({ webbing: metal('#ff7a1a', 0.85), anchors: metal('#2b2e33', 0.5) }), [])
  useEffect(
    () => () => {
      geometry?.webbing.dispose()
      geometry?.anchors.dispose()
    },
    [geometry],
  )
  useEffect(
    () => () => {
      materials.webbing.dispose()
      materials.anchors.dispose()
    },
    [materials],
  )
  if (!geometry) return null
  return (
    <group>
      <mesh geometry={geometry.webbing} material={materials.webbing} />
      <mesh geometry={geometry.anchors} material={materials.anchors} />
    </group>
  )
}
