import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, TubeGeometry, Vector3, type BufferGeometry } from 'three'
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

/** Rim disc with spokes, axle along X, slightly wider than the tire so it shows on both sides. */
export const createRimGeometry = (radius: number, width: number, spokes = 5): BufferGeometry => {
  const parts: BufferGeometry[] = [new CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.9, 16, 1).rotateZ(Math.PI / 2)]
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    parts.push(
      new BoxGeometry(width * 1.04, radius * 0.5, 0.07)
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
