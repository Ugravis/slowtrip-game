/**
 * Greybox building block: a height grid over a local rectangle, closed by
 * vertical skirts down to the floor (y = 0). Local frame: `s` runs forward,
 * `t` to the right, matching the vehicle convention (yaw 0: forward is -Z, right is +X).
 */
export interface Placement {
  x: number
  z: number
  /** Rotation around +Y, same convention as `headingOf`. */
  yaw: number
}

export interface HeightBlock {
  place: Placement
  /** Forward samples, non-decreasing. A repeated value makes a vertical face (step). */
  s: number[]
  /** Lateral samples, increasing. */
  t: number[]
  /** Heights above the floor, row-major by `s`: heights[i * t.length + j]. */
  heights: number[]
  /** Linear RGB, 0..1. */
  color: [number, number, number]
}

export interface BlockMesh {
  positions: Float32Array
  colors: Float32Array
  indices: Uint32Array
}

/** Local (s, t) to world (x, z). */
export const toWorld = (p: Placement, s: number, t: number): { x: number; z: number } => {
  const sin = Math.sin(p.yaw)
  const cos = Math.cos(p.yaw)
  return { x: p.x - s * sin + t * cos, z: p.z - s * cos - t * sin }
}

const toLocal = (p: Placement, x: number, z: number): { s: number; t: number } => {
  const dx = x - p.x
  const dz = z - p.z
  const sin = Math.sin(p.yaw)
  const cos = Math.cos(p.yaw)
  return { s: -dx * sin - dz * cos, t: dx * cos - dz * sin }
}

/** Index i with a[i] <= v <= a[i + 1] and a[i] < a[i + 1], or -1 when outside. */
const span = (a: number[], v: number): number => {
  if (v < a[0]! || v > a[a.length - 1]!) return -1
  for (let i = a.length - 2; i >= 0; i--) if (a[i]! <= v && a[i]! < a[i + 1]!) return i
  return -1
}

/** Block surface height at a world point, or null when the point is outside the block. */
export const blockHeightAt = (b: HeightBlock, x: number, z: number): number | null => {
  const { s, t } = toLocal(b.place, x, z)
  const i = span(b.s, s)
  const j = span(b.t, t)
  if (i < 0 || j < 0) return null
  const n = b.t.length
  const u = (s - b.s[i]!) / (b.s[i + 1]! - b.s[i]!)
  const v = (t - b.t[j]!) / (b.t[j + 1]! - b.t[j]!)
  const h = (di: number, dj: number) => b.heights[(i + di) * n + j + dj]!
  return (1 - u) * ((1 - v) * h(0, 0) + v * h(0, 1)) + u * ((1 - v) * h(1, 0) + v * h(1, 1))
}

/** Extrudes a side profile [s, height][] across the lateral range [t0, t1]. */
export const profileBlock = (
  place: Placement,
  profile: [number, number][],
  t0: number,
  t1: number,
  color: HeightBlock['color'],
): HeightBlock => ({
  place,
  s: profile.map(([s]) => s),
  t: [t0, t1],
  heights: profile.flatMap(([, h]) => [h, h]),
  color,
})

/** Samples a height function on a grid. */
export const gridBlock = (
  place: Placement,
  s: number[],
  t: number[],
  height: (s: number, t: number) => number,
  color: HeightBlock['color'],
): HeightBlock => ({ place, s, t, heights: s.flatMap((si) => t.map((tj) => height(si, tj))), color })

const MIN_AREA = 1e-6

/** One indexed mesh for all blocks: top surfaces and skirts. Degenerate triangles are dropped (trimesh-safe). */
export const buildBlockMesh = (blocks: HeightBlock[]): BlockMesh => {
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const vertex = (b: HeightBlock, s: number, t: number, y: number): number => {
    const w = toWorld(b.place, s, t)
    pos.push(w.x, y, w.z)
    col.push(...b.color)
    return pos.length / 3 - 1
  }
  const tri = (a: number, b: number, c: number) => {
    const ax = pos[b * 3]! - pos[a * 3]!, ay = pos[b * 3 + 1]! - pos[a * 3 + 1]!, az = pos[b * 3 + 2]! - pos[a * 3 + 2]!
    const bx = pos[c * 3]! - pos[a * 3]!, by = pos[c * 3 + 1]! - pos[a * 3 + 1]!, bz = pos[c * 3 + 2]! - pos[a * 3 + 2]!
    const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
    if (area > MIN_AREA) idx.push(a, b, c)
  }
  // Counter-clockwise seen from outside.
  const quad = (a: number, b: number, c: number, d: number) => {
    tri(a, b, c)
    tri(a, c, d)
  }

  for (const b of blocks) {
    const ns = b.s.length
    const nt = b.t.length
    const top: number[] = []
    for (let i = 0; i < ns; i++)
      for (let j = 0; j < nt; j++) top.push(vertex(b, b.s[i]!, b.t[j]!, b.heights[i * nt + j]!))
    const at = (i: number, j: number) => top[i * nt + j]!
    for (let i = 0; i < ns - 1; i++)
      for (let j = 0; j < nt - 1; j++) quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j))

    // Skirts: walk each border edge and drop it to the floor.
    const floor = (k: number) => {
      pos.push(pos[k * 3]!, 0, pos[k * 3 + 2]!)
      col.push(...b.color)
      return pos.length / 3 - 1
    }
    const edge = (a: number, c: number) => quad(a, floor(a), floor(c), c)
    for (let j = 0; j < nt - 1; j++) {
      edge(at(0, j + 1), at(0, j))
      edge(at(ns - 1, j), at(ns - 1, j + 1))
    }
    for (let i = 0; i < ns - 1; i++) {
      edge(at(i, 0), at(i + 1, 0))
      edge(at(i + 1, nt - 1), at(i, nt - 1))
    }
  }
  return { positions: new Float32Array(pos), colors: new Float32Array(col), indices: new Uint32Array(idx) }
}
