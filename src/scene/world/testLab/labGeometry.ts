import { BufferAttribute, BufferGeometry, Euler, Float32BufferAttribute, Matrix4, Vector3 } from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BlockMesh, LabLabel, LabRing, LabRock, LabSegment } from '@/game/world/testLab'
import { GRID_TILE, LABEL_ASPECT, LABEL_TEXT_FILL } from './labTextures'

/** Flat-shaded blocks with world-space UVs projected on each face's dominant axis: the grid reads in meters. */
export const blockGeometry = (mesh: BlockMesh): BufferGeometry => {
  const indexed = new BufferGeometry()
  indexed.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  indexed.setAttribute('color', new BufferAttribute(mesh.colors, 3))
  indexed.setIndex(new BufferAttribute(mesh.indices, 1))
  const g = indexed.toNonIndexed()
  indexed.dispose()
  g.computeVertexNormals()
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i += 3) {
    const ax = Math.abs(n.getX(i))
    const ay = Math.abs(n.getY(i))
    const az = Math.abs(n.getZ(i))
    for (let k = i; k < i + 3; k++) {
      const [a, b] = ay >= ax && ay >= az ? [p.getX(k), p.getZ(k)] : ax >= az ? [p.getZ(k), p.getY(k)] : [p.getX(k), p.getY(k)]
      uv[k * 2] = a / GRID_TILE
      uv[k * 2 + 1] = b / GRID_TILE
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  g.computeBoundingSphere()
  return g
}

export const rockGeometry = (rocks: LabRock[]): BufferGeometry => {
  // mergeGeometries cannot merge nothing: a map without rocks gets an empty mesh.
  if (rocks.length === 0) return new BufferGeometry()
  const parts = rocks.map(({ center, points }) => {
    const v: Vector3[] = []
    for (let i = 0; i < points.length; i += 3)
      v.push(new Vector3(points[i]! + center.x, points[i + 1]! + center.y, points[i + 2]! + center.z))
    return new ConvexGeometry(v)
  })
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** Lifted off the surface to avoid z-fighting; the materials also use polygon offset. */
const LIFT = 0.01
const RING_SEGMENTS = 128

/** All painted lines in one flat geometry. */
export const markingsGeometry = (segments: LabSegment[], rings: LabRing[]): BufferGeometry => {
  const pos: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (const { ax, az, bx, bz, width } of segments) {
    const len = Math.hypot(bx - ax, bz - az)
    const nx = (-(bz - az) / len) * (width / 2)
    const nz = ((bx - ax) / len) * (width / 2)
    quad([ax - nx, LIFT, az - nz], [ax + nx, LIFT, az + nz], [bx + nx, LIFT, bz + nz], [bx - nx, LIFT, bz - nz])
  }
  for (const { x, z, radius, width } of rings) {
    const r0 = radius - width / 2
    const r1 = radius + width / 2
    for (let k = 0; k < RING_SEGMENTS; k++) {
      const a0 = (k / RING_SEGMENTS) * Math.PI * 2
      const a1 = ((k + 1) / RING_SEGMENTS) * Math.PI * 2
      const p = (r: number, a: number) => [x + r * Math.cos(a), LIFT, z + r * Math.sin(a)]
      quad(p(r0, a0), p(r1, a0), p(r1, a1), p(r0, a1))
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeBoundingSphere()
  return g
}

/** One quad per label, laid on its surface and mapped to its atlas cell. */
export const labelsGeometry = (labels: LabLabel[], rects: [number, number, number, number][]): BufferGeometry => {
  const pos: number[] = []
  const uv: number[] = []
  const m = new Matrix4()
  const e = new Euler()
  const v = new Vector3()
  labels.forEach((l, i) => {
    const h = l.size / LABEL_TEXT_FILL
    const w = h * LABEL_ASPECT
    // Plane in XY, text up along +Y; laid flat so +Y points forward, then tilted onto the slope.
    m.makeRotationFromEuler(e.set(-Math.PI / 2 + l.pitch, l.yaw, 0, 'YXZ')).setPosition(l.position.x, l.position.y + LIFT, l.position.z)
    const [u0, v0, u1, v1] = rects[i]!
    const corner = (x: number, y: number) => {
      v.set(x, y, 0).applyMatrix4(m)
      pos.push(v.x, v.y, v.z)
    }
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) corner((x * w) / 2, (y * h) / 2)
    uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeBoundingSphere()
  return g
}
