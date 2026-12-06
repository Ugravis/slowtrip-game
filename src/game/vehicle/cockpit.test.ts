import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { BODY, cockpitEye, createDriverPose, rimPoint, seatBoxes, solveTwoBone, steeringWheelAngle, updateDriverPose } from './cockpit'
import { VEHICLES, type BodyVolume } from './vehicleConfig'

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const inside = (p: Vec3, v: BodyVolume) =>
  Math.abs(p.x - v.center.x) <= v.halfExtents.x && Math.abs(p.y - v.center.y) <= v.halfExtents.y && Math.abs(p.z - v.center.z) <= v.halfExtents.z

/** Closest distance from point `p` to segment `a`-`b`. */
const toSegment = (p: Vec3, a: Vec3, b: Vec3) => {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const t = Math.min(Math.max(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2), 0), 1)
  return dist(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t })
}

describe('solveTwoBone', () => {
  it('reaches a target in range with both bones at length', () => {
    const root = { x: 0, y: 0, z: 0 }
    const mid = { x: 0, y: 0, z: 0 }
    const end = { x: 0, y: 0, z: 0 }
    solveTwoBone(root, { x: 0, y: 0, z: -0.5 }, 0.3, 0.34, { x: 0, y: -1, z: 0 }, mid, end)
    expect(end.z).toBeCloseTo(-0.5)
    expect(dist(root, mid)).toBeCloseTo(0.3)
    expect(dist(mid, end)).toBeCloseTo(0.34)
    // Bent toward the pole.
    expect(mid.y).toBeLessThan(0)
  })

  it('stops short of a target out of reach', () => {
    const end = { x: 0, y: 0, z: 0 }
    solveTwoBone({ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, 0.3, 0.34, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, end)
    expect(end.x).toBeCloseTo(0.64, 3)
  })
})

describe('steering wheel', () => {
  it('turns clockwise for a right turn, as the driver sees it', () => {
    const w = VEHICLES.sedan.spec.cockpit.wheel
    const top = rimPoint(w, Math.PI / 2, steeringWheelAngle(w, 0.1), { x: 0, y: 0, z: 0 })
    expect(top.x).toBeGreaterThan(w.center.x)
  })

  it('leans its top away from the driver', () => {
    const w = VEHICLES.truck.spec.cockpit.wheel
    const top = rimPoint(w, Math.PI / 2, 0, { x: 0, y: 0, z: 0 })
    expect(top.z).toBeLessThan(w.center.z)
  })
})

describe('driver seat, every vehicle', () => {
  for (const [id, { spec, tuning }] of Object.entries(VEHICLES)) {
    const c = spec.cockpit
    const pose = updateDriverPose(c, 0, createDriverPose())
    const eye = cockpitEye(c)

    it(`${id}: eyes in the cab, the head under its roof, the driver on the left or in the middle`, () => {
      const cab = spec.body.find((v) => inside(eye, v))
      expect(cab, id).toBeDefined()
      expect(eye.y + 0.13, id).toBeLessThan(cab!.center.y + cab!.halfExtents.y)
      expect(c.hip.x).toBeLessThanOrEqual(0)
      // Outer shoulder inside the cab's side (an offset cab beside the engine included).
      expect(c.hip.x - BODY.shoulderHalfWidth - 0.06, id).toBeGreaterThan(cab!.center.x - cab!.halfExtents.x)
    })

    it(`${id}: knees and elbows bent, feet and hands where they belong`, () => {
      for (let i = 0; i < 2; i++) {
        const leg = dist(pose.hip[i]!, pose.ankle[i]!) / (BODY.thigh + BODY.shank)
        expect(leg, id).toBeGreaterThan(0.6)
        expect(leg, id).toBeLessThan(0.97)
        const arm = dist(pose.shoulder[i]!, pose.grip[i]!) / (BODY.upperArm + BODY.forearm)
        expect(arm, id).toBeGreaterThan(0.6)
        expect(arm, id).toBeLessThan(0.95)
        // The IK reached its targets: heels on the floor, hands on the rim.
        expect(pose.ankle[i]!.z).toBeCloseTo(c.heel.z, 3)
        expect(dist(pose.grip[i]!, c.wheel.center)).toBeCloseTo(c.wheel.radius, 3)
      }
    })

    it(`${id}: the rim clears the thighs and stays under the eyes`, () => {
      const p = { x: 0, y: 0, z: 0 }
      for (let k = 0; k < 32; k++) {
        rimPoint(c.wheel, (k / 32) * Math.PI * 2, 0, p)
        for (let i = 0; i < 2; i++) expect(toSegment(p, pose.hip[i]!, pose.knee[i]!), id).toBeGreaterThan(0.09)
        expect(p.y, id).toBeLessThan(eye.y - 0.1)
      }
    })

    it(`${id}: sits on a seat standing on the floor`, () => {
      const [cushion, back, base] = seatBoxes(c)
      expect(cushion!.center.y + cushion!.size.y / 2).toBeLessThan(c.hip.y)
      // Seat back behind the hips.
      expect(back!.center.z).toBeGreaterThan(c.hip.z)
      const bottom = base ? base.center.y - base.size.y / 2 : cushion!.center.y - cushion!.size.y / 2
      expect(bottom).toBeCloseTo(c.heel.y, 1)
    })

    it(`${id}: 0.75 to 2 turns from center to lock`, () => {
      const turns = steeringWheelAngle(c.wheel, tuning.maxSteer) / (Math.PI * 2)
      expect(turns, id).toBeGreaterThan(0.75)
      expect(turns, id).toBeLessThan(2)
    })
  }
})
