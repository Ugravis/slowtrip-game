import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { EYE_FROM_NECK, VEHICLES, cockpitWindowX, createDriverPose, neckPivot, updateDriverPose } from '@/game/vehicle'
import { cockpitEyeAt, createCockpitLook, updateCockpitLook, type CockpitHead } from './cockpitCamera'

const toSegment = (p: Vec3, a: Vec3, b: Vec3) => {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const t = Math.min(Math.max(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2), 0), 1)
  return Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t, p.z - a.z - ab.z * t)
}

describe('cockpitCamera', () => {
  it('limits how far the head turns', () => {
    const l = createCockpitLook()
    updateCockpitLook(l, { yaw: 10, pitch: 10 }, 0, 1 / 60)
    expect(l.yaw).toBeLessThan(Math.PI)
    expect(l.yaw).toBeGreaterThan(2.5)
    expect(l.pitch).toBeLessThan(Math.PI / 2)
  })

  it('faces the road again once driving, not when parked', () => {
    const parked = createCockpitLook()
    const driving = createCockpitLook()
    updateCockpitLook(parked, { yaw: 1, pitch: 0 }, 0, 1 / 60)
    updateCockpitLook(driving, { yaw: 1, pitch: 0 }, 0, 1 / 60)
    for (let i = 0; i < 600; i++) {
      updateCockpitLook(parked, { yaw: 0, pitch: 0 }, 0, 1 / 60)
      updateCockpitLook(driving, { yaw: 0, pitch: 0 }, 10, 1 / 60)
    }
    expect(parked.yaw).toBe(1)
    expect(Math.abs(driving.yaw)).toBeLessThan(0.01)
  })
})

describe('cockpitEyeAt', () => {
  for (const [id, { spec }] of Object.entries(VEHICLES)) {
    const c = spec.cockpit
    const head: CockpitHead = { neck: neckPivot(c, { x: 0, y: 0, z: 0 }), eye: { ...EYE_FROM_NECK }, windowX: cockpitWindowX(c, spec.body) }
    const pose = updateDriverPose(c, 0, createDriverPose())
    const eye = { x: 0, y: 0, z: 0 }

    it(`${id}: the view never enters the driver's body`, () => {
      // Body parts as capsules: [from, to, radius]; head and neck are hidden in this view.
      const parts: [Vec3, Vec3, number][] = [
        [c.hip, pose.shoulderCenter, 0.11],
        [pose.shoulder[0], pose.shoulder[1], 0.06],
        ...[0, 1].flatMap((i): [Vec3, Vec3, number][] => [
          [pose.shoulder[i]!, pose.elbow[i]!, 0.05],
          [pose.elbow[i]!, pose.grip[i]!, 0.04],
          [pose.hip[i]!, pose.knee[i]!, 0.075],
        ]),
      ]
      for (let yaw = -2.95; yaw <= 2.8; yaw += 0.05)
        for (let pitch = -1.1; pitch <= 0.9; pitch += 0.1) {
          cockpitEyeAt(head, { yaw, pitch }, eye)
          for (const [a, b, r] of parts) expect(toSegment(eye, a, b) - r, `${id} ${yaw.toFixed(2)} ${pitch.toFixed(1)}`).toBeGreaterThan(0.09)
        }
    })

    it(`${id}: head out of the window to look back left, twisted past the right shoulder to look back right`, () => {
      cockpitEyeAt(head, { yaw: 2.8, pitch: 0 }, eye)
      expect(eye.x).toBeLessThan(head.windowX)
      cockpitEyeAt(head, { yaw: -2.95, pitch: 0 }, eye)
      expect(eye.x).toBeGreaterThan(pose.shoulder[1].x)
    })
  }
})
