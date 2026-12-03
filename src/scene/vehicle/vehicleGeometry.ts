import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, PlaneGeometry, TubeGeometry, Vector3, type BufferGeometry } from 'three'
import type { Panel } from '@/game/interior'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Unit cylinder along +Y, centered: placed between two points by scaling Y. */
export const createLinkGeometry = (): BufferGeometry => new CylinderGeometry(1, 1, 1, 8, 1)

/** Unit-height coil along +Y, centered. Scaling Y compresses the coils like a real spring. */
export const createSpringGeometry = (coils = 6, radius = 0.085, wire = 0.016): BufferGeometry => {
  const points: Vector3[] = []
  const steps = coils * 12
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = t * coils * Math.PI * 2
    points.push(new Vector3(Math.cos(a) * radius, t - 0.5, Math.sin(a) * radius))
  }
  return new TubeGeometry(new CatmullRomCurve3(points), steps, wire, 5, false)
}

/** Tire with tread lugs, axle along X. Lugs make the spin readable. */
export const createTireGeometry = (radius: number, width: number, lugs = 18): BufferGeometry => {
  const parts: BufferGeometry[] = [new CylinderGeometry(radius - 0.03, radius - 0.03, width, 28, 1).rotateZ(Math.PI / 2)]
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2
    parts.push(
      new BoxGeometry(width * 0.92, 0.05, 0.11)
        .translate(0, radius - 0.02, 0)
        .rotateX(a),
    )
  }
  return mergeAndDispose(parts)
}

/** How far the rim disc and spokes stand out of the tire sidewalls: clear of them, never coplanar (z-fighting). */
const RIM_PROUD = 0.015
const SPOKE_PROUD = 0.03

/** Rim disc with spokes, axle along X, standing out of both tire sidewalls by a fixed margin. */
export const createRimGeometry = (radius: number, width: number, spokes = 5): BufferGeometry => {
  const parts: BufferGeometry[] = [
    new CylinderGeometry(radius * 0.58, radius * 0.58, width + 2 * RIM_PROUD, 16, 1).rotateZ(Math.PI / 2),
  ]
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    parts.push(
      new BoxGeometry(width + 2 * SPOKE_PROUD, radius * 0.5, 0.07)
        .translate(0, radius * 0.25, 0)
        .rotateX(a),
    )
  }
  return mergeAndDispose(parts)
}

const mergeAndDispose = (parts: BufferGeometry[]): BufferGeometry => {
  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Incompatible geometries')
  return merged
}

/**
 * Body skin panels (see `shellPanels`) as one geometry, each a quad facing out of its face, moved
 * `inset` m inward.
 */
export const createPanelGeometry = (panels: readonly Panel[], inset = 0): BufferGeometry => {
  const parts = panels.map(({ axis, sign, at, rect: r }) => {
    const plane = new PlaneGeometry(r.u1 - r.u0, r.v1 - r.v0)
    const u = (r.u0 + r.u1) / 2
    const v = (r.v0 + r.v1) / 2
    const d = at - sign * inset
    // A plane faces +Z: turned to face out of its face, its width along u and height along v.
    if (axis === 'x') return plane.rotateY((sign * Math.PI) / 2).translate(d, v, u)
    if (axis === 'y') return plane.rotateX((-sign * Math.PI) / 2).translate(u, d, v)
    return (sign < 0 ? plane.rotateY(Math.PI) : plane).translate(u, v, d)
  })
  return mergeAndDispose(parts)
}
