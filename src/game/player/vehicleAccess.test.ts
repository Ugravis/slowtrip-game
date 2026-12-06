import { describe, expect, it } from 'vitest'
import { VEHICLES, bodyBounds } from '@/game/vehicle'
import { distanceToBody, driverEye, exitSpots, nearestDoor, nearestInReach, toWorld, type VehiclePose } from './vehicleAccess'

const bounds = { min: { x: -1, y: 0, z: -2 }, max: { x: 1, y: 1, z: 2 } }
const at = (x: number, z: number, heading = 0): VehiclePose => ({ position: { x, y: 0, z }, heading })

describe('vehicleAccess', () => {
  it('measures the distance to the footprint, 0 inside', () => {
    expect(distanceToBody(at(0, 0), bounds, 0, 0)).toBe(0)
    expect(distanceToBody(at(0, 0), bounds, 3, 0)).toBeCloseTo(2)
    expect(distanceToBody(at(0, 0), bounds, 0, -5)).toBeCloseTo(3)
  })

  it('turns the footprint with the heading', () => {
    // Heading π/2: the nose points to -X, the long side lies along X.
    expect(distanceToBody(at(0, 0, Math.PI / 2), bounds, 3, 0)).toBeCloseTo(1)
    expect(distanceToBody(at(0, 0, Math.PI / 2), bounds, 0, 3)).toBeCloseTo(2)
  })

  it('puts the chassis front (-Z local) along the heading', () => {
    const front = toWorld(at(0, 0, Math.PI / 2), 0, -1)
    expect(front.x).toBeCloseTo(-1)
    expect(front.z).toBeCloseTo(0)
  })

  it('picks the closest vehicle within reach', () => {
    const fleet = [
      { id: 'a', pose: at(0, 0), bounds },
      { id: 'b', pose: at(4, 0), bounds },
    ]
    expect(nearestInReach(fleet, 1.8, 0)).toBe('a')
    expect(nearestInReach(fleet, 2.8, 0)).toBe('b')
    expect(nearestInReach(fleet, 0, 10)).toBeNull()
  })

  it('gets out on the driver side first, clear of the body', () => {
    const spec = VEHICLES.solidAxle.spec
    const b = bodyBounds(spec)
    const pose = at(10, 5, 0.7)
    const [driver, ...others] = exitSpots(pose, b, driverEye(spec))
    // Driver side: left (-X local).
    const local = { x: (driver!.x - 10) * Math.cos(0.7) - (driver!.z - 5) * Math.sin(0.7) }
    expect(local.x).toBeLessThan(b.min.x)
    for (const s of [driver!, ...others]) expect(distanceToBody(pose, b, s.x, s.z)).toBeGreaterThan(0.5)
  })

  it('seats the driver inside the cab of every vehicle', () => {
    for (const { spec } of Object.values(VEHICLES)) {
      const eye = driverEye(spec)
      const b = bodyBounds(spec)
      expect(eye.x).toBeLessThanOrEqual(0)
      expect(eye.y).toBeLessThan(b.max.y)
      expect(eye.z).toBeGreaterThan(b.min.z)
    }
  })
})

describe('nearestDoor', () => {
  const handles = [
    { x: -1, y: 0.6, z: -0.5 },
    { x: -1, y: 0.6, z: 0.6 },
  ]

  it('picks the closest handle within reach, null beyond', () => {
    expect(nearestDoor(at(0, 0), handles, -1.5, -0.4)).toBe(0)
    expect(nearestDoor(at(0, 0), handles, -1.5, 0.5)).toBe(1)
    expect(nearestDoor(at(0, 0), handles, -3, 0)).toBeNull()
  })

  it('turns the handles with the heading', () => {
    // Heading π: the left side faces +X.
    expect(nearestDoor(at(0, 0, Math.PI), handles, 1.5, 0.4)).toBe(0)
  })
})
