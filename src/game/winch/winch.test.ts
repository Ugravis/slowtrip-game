import { describe, expect, it } from 'vitest'
import { AnchorRegistry, anchorPoint, nearestChoices, towAnchor, type Anchor } from './anchors'
import { wrapOverGround } from './cablePath'
import { MAX_CABLE_POINTS, cableShape } from './cableShape'
import { convexSection, strapRing } from './strap'
import { CABLE_LENGTH, Winch, cableSpan, type WinchSpec } from './winch'

const SPEC: WinchSpec = { label: 'front', mount: { x: 0, y: 0.3, z: -2.5 } }
const MASS = 2500
const DT = 1 / 60
const post = (x: number, z: number, y = 0.5, id = `p${x}:${z}`): Anchor => ({ id, kind: 'bollard', position: { x, y, z }, radius: 0.1 })
const still = { x: 0, y: 0, z: 0 }
const flat = () => 0
/** 4 m ledge north of z = -5 (forward is -Z). */
const ledge = (_x: number, z: number) => (z < -5 ? 4 : 0)
const v3 = () => ({ x: 0, y: 0, z: 0 })

describe('AnchorRegistry', () => {
  it('finds only anchors within range, across grid cells', () => {
    const reg = new AnchorRegistry()
    reg.add(post(0, 10))
    reg.add(post(0, -29))
    reg.add(post(40, 0))
    reg.add(post(-100, 0))
    const out: Anchor[] = []
    expect(reg.query({ x: 0, y: 0.5, z: 0 }, 30, out)).toBe(2)
    reg.remove('p0:10')
    expect(reg.query({ x: 0, y: 0.5, z: 0 }, 30, out)).toBe(1)
  })

  it('puts the strap point on the side facing the vehicle', () => {
    const out = anchorPoint({ ...post(0, 0), radius: 0.5 }, { x: 3, y: 0, z: 4 }, v3())
    expect(out.x).toBeCloseTo(0.3)
    expect(out.z).toBeCloseTo(0.4)
  })
})

describe('nearestChoices', () => {
  const at = (id: string, kind: Anchor['kind'], x: number): Anchor => ({ id, kind, position: { x, y: 0, z: 0 }, radius: 0.5 })
  it('keeps every bollard and tow point, and only the nearest props', () => {
    const list = [at('r9', 'rock', 9), at('b', 'bollard', 15), at('r1', 'rock', 1), at('t5', 'tree', 5), at('tow', 'towPoint', 12), at('s3', 'stump', 3)]
    expect(nearestChoices(list, { x: 0, y: 0, z: 0 }, 2)).toBe(4)
    expect(list.map((a) => a.id).sort()).toEqual(['b', 'r1', 's3', 'tow'])
  })
})

describe('wrapOverGround', () => {
  it('leaves a cable over flat ground straight', () => {
    expect(wrapOverGround({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0.5, z: -15 }, flat, [v3(), v3()])).toBe(0)
  })

  it('bends the cable over a ledge edge instead of through it', () => {
    const bends = Array.from({ length: 8 }, v3)
    const n = wrapOverGround({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 5, z: -12 }, ledge, bends)
    expect(n).toBeGreaterThan(0)
    // First bend on the edge, at the ledge's height.
    expect(bends[0]!.z).toBeLessThan(-4.5)
    expect(bends[0]!.z).toBeGreaterThan(-5.6)
    expect(bends[0]!.y).toBeGreaterThan(4)
    // The path is longer than the straight line.
    expect(cableSpan({ x: 0, y: 0.5, z: 0 }, post(0, -12, 5), ledge)).toBeGreaterThan(Math.hypot(4.5, 12))
  })
})

describe('cable path while driving', () => {
  it('changes length smoothly as the vehicle moves toward a ledge: no jumps from resampling', () => {
    const anchor = post(0.3, -12, 5)
    let previous = cableSpan({ x: 0, y: 0.5, z: 0 }, anchor, ledge)
    let worst = 0
    for (let z = -0.01; z > -4; z -= 0.01) {
      const span = cableSpan({ x: 0.002 * z, y: 0.5, z }, anchor, ledge)
      worst = Math.max(worst, Math.abs(span - previous))
      previous = span
    }
    // Never more than the 1 cm moved.
    expect(worst).toBeLessThan(0.0105)
  })
})

describe('cableShape', () => {
  const pts = Array.from({ length: MAX_CABLE_POINTS }, v3)
  const from = { x: 0, y: 0.5, z: 0 }

  it('keeps every drawn point above the ground, taut over a ledge or slack', () => {
    const end = { x: 0, y: 5, z: -12 }
    for (const length of [13.5, 18, 25]) {
      const n = cableShape(from, end, length, ledge, pts)
      for (let i = 0; i < n; i++) expect(pts[i]!.y).toBeGreaterThanOrEqual(ledge(pts[i]!.x, pts[i]!.z))
    }
  })

  it('shows the slack: the more cable out, the lower its middle, down to the ground', () => {
    const end = { x: 0, y: 0.5, z: -10 }
    const middle = (length: number) => {
      const n = cableShape(from, end, length, flat, pts)
      return pts[Math.floor(n / 2)]!.y
    }
    expect(middle(10)).toBeCloseTo(0.5, 2)
    expect(middle(10.05)).toBeLessThan(0.5)
    expect(middle(10.05)).toBeGreaterThan(middle(10.2))
    expect(middle(14)).toBeCloseTo(0.02, 2)
  })
})

describe('Winch', () => {
  it('is rated at 1.5 times the vehicle weight, with 20 m of cable', () => {
    const w = new Winch(SPEC, MASS)
    expect(w.capacity).toBeCloseTo(1.5 * MASS * 9.81)
    expect(w.cableLength).toBe(CABLE_LENGTH)
  })

  it('refuses an anchor past the cable length, over the ground too', () => {
    const w = new Winch(SPEC, MASS)
    expect(w.attach(post(0, -25), { x: 0, y: 0.5, z: 0 })).toBe(false)
    expect(w.attach(post(0, -18), { x: 0, y: 0.5, z: 0 })).toBe(true)
    // 19 m straight, but up and over a 4 m ledge: too far.
    expect(new Winch(SPEC, MASS).attach(post(0, -18.5, 4.6), { x: 0, y: 0.5, z: 0 }, (_x, z) => (z < -2 ? 4 : 0))).toBe(false)
  })

  it('takes up slack fast, then slows down under load', () => {
    const w = new Winch(SPEC, MASS)
    const fairlead = { x: 0, y: 0.5, z: 0 }
    w.attach(post(0, -15), fairlead)
    w.length = 19
    const before = w.length
    w.step(1, fairlead, still, DT)
    const slackSpeed = (before - w.length) / DT
    expect(slackSpeed).toBeGreaterThan(1)
    // Wind until loaded.
    for (let i = 0; i < 60 * 10; i++) w.step(1, fairlead, still, DT)
    const loaded = w.length
    w.step(1, fairlead, still, DT)
    expect((loaded - w.length) / DT).toBeLessThan(0.5)
    expect(w.direction.z).toBeCloseTo(-1)
  })

  it('pulls toward the ledge edge, not through it', () => {
    const w = new Winch(SPEC, MASS)
    const fairlead = { x: 0, y: 0.5, z: 0 }
    expect(w.attach(post(0, -12, 5), fairlead, ledge)).toBe(true)
    for (let i = 0; i < 60 * 5; i++) w.step(1, fairlead, still, DT, ledge)
    expect(w.tension).toBeGreaterThan(0)
    // Toward the edge (4.5 m up, 5 m ahead), steeper than the straight line to the anchor (4.5 up, 12 ahead).
    expect(w.direction.y / -w.direction.z).toBeGreaterThan(0.6)
  })

  it('never pulls past its capacity: it stalls and the brake slips', () => {
    const w = new Winch(SPEC, MASS)
    const fairlead = { x: 0, y: 0.5, z: 0 }
    w.attach(post(0, -15), fairlead)
    for (let i = 0; i < 60 * 20; i++) w.step(1, fairlead, still, DT)
    expect(w.tension).toBeLessThanOrEqual(w.capacity)
    expect(w.stalled).toBe(true)
    const before = w.length
    for (let i = 0; i < 60; i++) {
      fairlead.z += 2 * DT
      expect(w.step(0, fairlead, { x: 0, y: 0, z: 2 }, DT)).toBeLessThanOrEqual(w.capacity)
    }
    expect(w.length).toBeGreaterThan(before)
  })

  it('pays out up to the cable length, then goes slack', () => {
    const w = new Winch(SPEC, MASS)
    const fairlead = { x: 0, y: 0.5, z: 0 }
    w.attach(post(0, -10), fairlead)
    for (let i = 0; i < 60 * 10; i++) w.step(-1, fairlead, still, DT)
    expect(w.length).toBe(CABLE_LENGTH)
    expect(w.tension).toBe(0)
  })
  it('on a tow point: pulls the other vehicle back along the cable, damped on the relative speed', () => {
    const tow = towAnchor('sedan', { label: 'rear', mount: { x: 0, y: 0.3, z: 2.3 } })
    tow.position.z = -10
    const w = new Winch(SPEC, MASS)
    const fairlead = { x: 0, y: 0.5, z: 0 }
    expect(w.attach(tow, fairlead, null, 1300)).toBe(true)
    // The towed vehicle drives off: the cable stretches and pulls it back toward the fairlead.
    let t = 0
    for (let i = 0; i < 30; i++) {
      tow.position.z -= 1 * DT
      t = w.step(0, fairlead, still, DT, null, { x: 0, y: 0, z: -1 })
    }
    expect(t).toBeGreaterThan(0)
    expect(w.direction.z).toBeLessThan(-0.99)
    expect(w.endDirection.z).toBeGreaterThan(0.99)
    // Same stretch, both ends closing in: less pull than both ends still.
    const closing = new Winch(SPEC, MASS)
    const restful = new Winch(SPEC, MASS)
    for (const x of [closing, restful]) x.attach(tow, fairlead, null, 1300)
    tow.position.z -= 0.5
    expect(closing.step(0, fairlead, { x: 0, y: 0, z: -0.3 }, DT, null, { x: 0, y: 0, z: 0.3 })).toBeLessThan(
      restful.step(0, fairlead, still, DT, null, still),
    )
  })

  it('softens its cable spring on a lighter towed vehicle: the reduced mass', () => {
    const tow = towAnchor('sedan', { label: 'rear', mount: { x: 0, y: 0, z: 0 } })
    tow.position.z = -10
    const fairlead = { x: 0, y: 0.5, z: 0 }
    const onPost = new Winch(SPEC, MASS)
    const onCar = new Winch(SPEC, MASS)
    onPost.attach(post(0, -10, 0.5), fairlead)
    onCar.attach(tow, fairlead, null, 1300)
    tow.position.z = -11
    tow.position.y = 0.5
    const far = { x: 0, y: 0.5, z: 1 }
    expect(onCar.step(0, fairlead, still, DT, null, still)).toBeLessThan(onPost.step(0, far, still, DT))
  })
})

describe('strap', () => {
  // Unit cube around the origin, as a rock's hull points.
  const cube = new Float32Array([-1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1, -1, 1, -1, 1, 1, -1, 1, 1, 1, -1, 1, 1])

  it('slices a boulder hull into its horizontal section', () => {
    const ring = convexSection(cube, 0.3)!
    expect(ring).toHaveLength(8)
    for (let i = 0; i < ring.length; i += 2) expect(Math.abs(ring[i]!) + Math.abs(ring[i + 1]!)).toBeCloseTo(2)
    expect(convexSection(cube, 2)).toBeNull()
  })

  it('hugs the outline a little outside it, and hooks on its side facing the vehicle', () => {
    const outline = convexSection(cube, 0)!
    const anchor: Anchor = { ...post(0, 0), radius: Math.SQRT2, outline }
    const ring = strapRing(anchor, 0.1)
    for (let i = 0; i < ring.length; i += 2) expect(Math.hypot(ring[i]!, ring[i + 1]!)).toBeCloseTo(Math.SQRT2 + 0.1)
    const p = anchorPoint(anchor, { x: 10, y: 0, z: 9 }, v3())
    expect(p.x).toBeCloseTo(1)
    expect(p.z).toBeCloseTo(1)
  })

  it('rings a round post', () => {
    const ring = strapRing(post(0, 0), 0.05)
    for (let i = 0; i < ring.length; i += 2) expect(Math.hypot(ring[i]!, ring[i + 1]!)).toBeCloseTo(0.15)
  })
})
