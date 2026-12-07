import { describe, expect, it } from 'vitest'
import type { Vec3 } from '@/game/core/math'
import { DRAG_SPEED, createGarageCamera, dragOrbit, focusView, orbitEye, orbitUp, setGoal, stepGarageCamera, zoomOrbit, type FocusFrame } from './garageCamera'

const frame: FocusFrame = { min: { x: -1, y: -0.5, z: -2.5 }, max: { x: 1, y: 1.5, z: 2.5 }, hitch: { x: 0, y: -0.3, z: 2.7 }, headY: 0.5, tailY: 0.5 }
const at = (p: Vec3) => (l: Vec3): Vec3 => ({ x: l.x + p.x, y: l.y + p.y, z: l.z + p.z })

describe('garage camera', () => {
  it('frames the head lamps from the front and the hitch from behind', () => {
    const head = focusView('head', frame, 0, at({ x: 0, y: 0, z: 0 }))
    expect(orbitEye(head, { x: 0, y: 0, z: 0 }).z).toBeLessThan(frame.min.z)
    const hitch = focusView('hitch', frame, 0, at({ x: 10, y: 0, z: 0 }))
    expect(hitch.target).toEqual({ x: 10, y: -0.3, z: 2.7 })
    expect(orbitEye(hitch, { x: 0, y: 0, z: 0 }).z).toBeGreaterThan(frame.max.z)
  })

  it('turns with the heading', () => {
    const tail = focusView('tail', frame, Math.PI, at({ x: 0, y: 0, z: 0 }))
    // Facing +Z, its rear is toward -Z: the camera there.
    expect(orbitEye(tail, { x: 0, y: 0, z: 0 }).z).toBeLessThan(0)
  })

  it('eases to the goal the short way round, then settles', () => {
    const cam = createGarageCamera(focusView('overview', frame, 0, at({ x: 0, y: 0, z: 0 })))
    cam.current.yaw = 3
    setGoal(cam, { ...cam.current, yaw: -3, target: { x: 1, y: 0, z: 0 } })
    expect(Math.abs(cam.goal.yaw - 3)).toBeLessThan(0.3)
    let steps = 0
    while (stepGarageCamera(cam, 1 / 60) && steps < 1000) steps++
    expect(steps).toBeLessThan(1000)
    expect(cam.current.target.x).toBe(1)
  })

  it('turns freely over the top, and clamps the zoom', () => {
    const cam = createGarageCamera(focusView('overview', frame, 0, at({ x: 0, y: 0, z: 0 })))
    const start = cam.current.pitch
    dragOrbit(cam, 0, Math.PI / DRAG_SPEED)
    expect(cam.current.pitch).toBeCloseTo(start + Math.PI)
    expect(orbitUp(cam.current)).toBe(-1)
    zoomOrbit(cam, 1000)
    expect(cam.goal.distance).toBe(40)
  })

  it('frames the head-up display from the driver\'s eyes, zooming in that close', () => {
    const hud = { eye: { x: -0.4, y: 1.2, z: -0.3 }, radius: 0.7, pitch: 0.3 }
    const view = focusView('hud', { ...frame, hud }, 0, at({ x: 0, y: 0, z: 0 }))
    const eye = orbitEye(view, { x: 0, y: 0, z: 0 })
    expect(eye.x).toBeCloseTo(hud.eye.x)
    expect(eye.y).toBeCloseTo(hud.eye.y)
    expect(eye.z).toBeCloseTo(hud.eye.z)
    const cam = createGarageCamera(view)
    setGoal(cam, view)
    expect(cam.goal.distance).toBeCloseTo(0.7)
    zoomOrbit(cam, 0.1)
    expect(cam.goal.distance).toBeCloseTo(0.7)
  })
})
