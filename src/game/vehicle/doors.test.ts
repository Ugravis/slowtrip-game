import { describe, expect, it } from 'vitest'
import { VEHICLES } from './vehicleConfig'
import { Quaternion, Vector3 } from 'three'
import { DOOR_SWING_TIME, DoorSet, FLAP_HOLD, FuelFlap, doorPoint, doorRotation, driverDoor, type VehicleDoorSpec } from './doors'

const pickupDoors = VEHICLES.pickup.spec.doors ?? []
const byId = (id: string): VehicleDoorSpec => {
  const door = pickupDoors.find((d) => d.id === id)
  if (!door) throw new Error(`no door ${id}`)
  return door
}
const swung = (door: VehicleDoorSpec, angle: number) => doorPoint(door, angle, door.handle, { x: 0, y: 0, z: 0 })

describe('vehicle doors', () => {
  it('keeps points on the hinge line, and distances to it', () => {
    const door = byId('frontLeft')
    const onHinge = doorPoint(door, 1, { x: -0.95, y: 0.8, z: -1.6 }, { x: 0, y: 0, z: 0 })
    expect(onHinge).toEqual({ x: expect.closeTo(-0.95), y: expect.closeTo(0.8), z: expect.closeTo(-1.6) })
    const h = swung(door, 1)
    expect(Math.hypot(h.x - door.hinge.x, h.z - door.hinge.z)).toBeCloseTo(Math.hypot(door.handle.x - door.hinge.x, door.handle.z - door.hinge.z))
  })

  it('swings the pick-up cab doors out, never into the cab', () => {
    for (const id of ['frontLeft', 'rearLeft']) expect(swung(byId(id), 0.5).x).toBeLessThan(-0.95)
    for (const id of ['frontRight', 'rearRight']) expect(swung(byId(id), 0.5).x).toBeGreaterThan(0.95)
  })

  it('drops the tailgate back, flat when open', () => {
    const gate = byId('tailgate')
    const h = swung(gate, gate.openAngle)
    expect(h.y).toBeCloseTo(gate.hinge.y)
    expect(h.z).toBeGreaterThan(gate.hinge.z)
  })

  it('swings a toggled door open in DOOR_SWING_TIME, and back', () => {
    const set = new DoorSet(pickupDoors)
    set.toggle(0)
    set.step(DOOR_SWING_TIME / 2)
    expect(set.angle(0)).toBeCloseTo(pickupDoors[0]!.openAngle / 2)
    set.step(DOOR_SWING_TIME)
    expect(set.angle(0)).toBeCloseTo(pickupDoors[0]!.openAngle)
    expect(set.angle(1)).toBe(0)
    set.toggle(0)
    set.step(DOOR_SWING_TIME * 2)
    expect(set.angle(0)).toBe(0)
  })

  it('moves the handle with the door', () => {
    const set = new DoorSet(pickupDoors)
    set.toggle(0)
    set.step(DOOR_SWING_TIME)
    expect(set.handle(0, { x: 0, y: 0, z: 0 }).x).toBeLessThan(pickupDoors[0]!.handle.x)
  })

  it("finds the driver's door from the seat", () => {
    expect(pickupDoors[driverDoor(pickupDoors, VEHICLES.pickup.spec.cockpit.hip)]?.id).toBe('frontLeft')
    expect(driverDoor([], { x: 0, y: 0, z: 0 })).toBe(-1)
  })

  it('swings the tailgate collider with the tailgate, lying flat behind the bed when open', () => {
    const gate = byId('tailgate')
    const volume = VEHICLES.pickup.spec.body.find((v) => v.door === 'tailgate')!
    const q = doorRotation(gate, gate.openAngle, { x: 0, y: 0, z: 0, w: 1 })
    const top = { x: 0, y: volume.center.y + volume.halfExtents.y, z: volume.center.z }
    // A hull point, turned about the collider's swung center, lands where the door would put it.
    const center = doorPoint(gate, gate.openAngle, volume.center, { x: 0, y: 0, z: 0 })
    const local = new Vector3(top.x - volume.center.x, top.y - volume.center.y, top.z - volume.center.z)
    const moved = local.applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(new Vector3(center.x, center.y, center.z))
    const expected = doorPoint(gate, gate.openAngle, top, { x: 0, y: 0, z: 0 })
    expect(moved.x).toBeCloseTo(expected.x)
    expect(moved.y).toBeCloseTo(expected.y)
    expect(moved.z).toBeCloseTo(expected.z)
    expect(moved.z).toBeGreaterThan(gate.hinge.z + 0.3)
  })
})

describe('fuel flap', () => {
  const spec = VEHICLES.pickup.spec.fuelFlap!
  const run = (flap: FuelFlap, seconds: number, refueled: (t: number) => number) => {
    for (let t = 0; t < seconds; t += 0.05) flap.step(0.05, refueled(t))
  }

  it('opens while the tank fills, then shuts', () => {
    const flap = new FuelFlap(spec)
    run(flap, 1, () => 0)
    expect(flap.angle()).toBe(0)
    let pumped = 0
    run(flap, 1, () => (pumped += 0.5))
    expect(flap.angle()).toBeCloseTo(spec.openAngle)
    run(flap, FLAP_HOLD - 0.1, () => pumped)
    expect(flap.angle()).toBeCloseTo(spec.openAngle)
    run(flap, DOOR_SWING_TIME + 0.2, () => pumped)
    expect(flap.angle()).toBe(0)
  })

  it('swings its free edge out of the left flank', () => {
    // The flap's rear edge, 16 cm behind the hinge, after a quarter turn: out to the left (-x).
    const p = doorPoint({ id: 'fuel', hinge: { x: 0, y: 0, z: 0 }, handle: { x: 0, y: 0, z: 0 }, ...spec }, Math.PI / 2, { x: 0, y: 0, z: 0.16 }, { x: 0, y: 0, z: 0 })
    expect(p.x).toBeCloseTo(-0.16)
  })
})

