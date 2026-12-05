import { describe, expect, it } from 'vitest'
import { createWalkState } from '@/game/player'
import { TRAILERS } from '@/game/trailer'
import { FITOUT_LAYOUTS } from './layouts'
import { VEHICLES, buildFrameLayout } from '@/game/vehicle'
import {
  CABIN_RADIUS,
  CAMPER_FITOUT as spec,
  DOOR_TIME,
  Doors,
  EXIT_DEPTH,
  doorInReach,
  enteringOpening,
  helmInReach,
  PLANE_AXES,
  floorPlates,
  leafBox,
  leafPose,
  openingHoles,
  shellPanels,
  type Panel,
  moveCabin,
  wallCoords,
  cabinUse,
  type CabinState,
  type LeafPose,
} from '.'

const SIDE = 0
const REAR = 1
/** Feet height outside, chassis space: the lifted van's floor about 1 m up. */
const GROUND = spec.floor - 1

const openAll = (): Doors => {
  const d = new Doors(spec)
  d.toggle(SIDE)
  d.toggle(REAR)
  d.step(DOOR_TIME)
  return d
}

const cabin = (x: number, z: number, y = spec.floor): CabinState => ({ ...createWalkState({ x, y, z }), ground: GROUND })

/** Walks at `speed` m/s along (dx, dz) for at most `seconds`, 60 Hz; the heights and whether it got out. */
const walk = (s: CabinState, doors: Doors, dx: number, dz: number, seconds: number, speed = 3.4) => {
  const dt = 1 / 60
  const heights = [s.position.y]
  for (let t = 0; t < seconds; t += dt) {
    const out = moveCabin(s, { x: dx * speed * dt, y: 0, z: dz * speed * dt }, spec, doors)
    heights.push(s.position.y)
    if (out) return { out: true, heights }
  }
  return { out: false, heights }
}

describe('camper fit-out', () => {
  it('is the 4x4 panel van\'s, its garage under the bed', () => {
    const van = VEHICLES.van4x4.spec
    expect(van.interior).toBe(spec)
    const bed = spec.obstacles[0]!
    expect(van.cargo!.center.y + van.cargo!.halfExtents.y).toBeLessThanOrEqual(bed.center.y + bed.size.y / 2)
  })

  it('leaves standing room under the roof', () => {
    expect(spec.ceiling - spec.floor).toBeGreaterThan(1.8)
  })
})

describe('doors', () => {
  it('open over DOOR_TIME, passable only once fully open', () => {
    const d = new Doors(spec)
    d.toggle(SIDE)
    d.step(DOOR_TIME / 2)
    expect(d.passable(SIDE)).toBe(false)
    d.step(DOOR_TIME / 2 + 1e-6)
    expect(d.passable(SIDE)).toBe(true)
    d.toggle(SIDE)
    d.step(DOOR_TIME)
    expect(d.progress[SIDE]).toBe(0)
  })

  it('never let the walker through the rear doors: the bed fills them', () => {
    expect(openAll().passable(REAR)).toBe(false)
  })

  it('slide the side leaf back along the body, swing the rear leaves out square', () => {
    const pose: LeafPose = { x: 0, z: 0, rotY: 0, width: 0 }
    const side = spec.openings[SIDE]!
    const leaf = side.leaves[0]!
    leafPose(spec, side, leaf, 1, pose)
    expect(pose.z).toBeCloseTo(leaf.from + (leaf.kind === 'slide' ? leaf.travel : 0))
    expect(pose.x).toBeGreaterThan(spec.outer.right)
    const rear = spec.openings[REAR]!
    for (const l of rear.leaves) {
      leafPose(spec, rear, l, 1, pose)
      // The leaf's +X (cos, -sin of rotY) points out of the rear face.
      expect(-Math.sin(pose.rotY)).toBeCloseTo(1)
      leafPose(spec, rear, l, 0, pose)
      expect(Math.abs(Math.cos(pose.rotY))).toBeCloseTo(1)
    }
  })
})

describe('cabin walk', () => {
  it('keeps the walker in the room with the doors shut', () => {
    const s = cabin(0, 0.5)
    expect(walk(s, new Doors(spec), 1, 0, 2).out).toBe(false)
    expect(s.position.x).toBeCloseTo(spec.max.x - CABIN_RADIUS)
  })

  it('stops at the furniture', () => {
    const s = cabin(0, 0.5)
    walk(s, new Doors(spec), 0, 1, 2)
    expect(s.position.z).toBeCloseTo(spec.obstacles.at(-1)!.center.z - spec.obstacles.at(-1)!.size.z / 2 - CABIN_RADIUS)
  })

  it('steps down and out through the open side door, never jumping', () => {
    const s = cabin(0, 0.5)
    const { out, heights } = walk(s, openAll(), 1, 0, 2)
    expect(out).toBe(true)
    expect(wallCoords(spec, 'right', s.position.x, s.position.z).depth).toBeGreaterThanOrEqual(EXIT_DEPTH - 0.06)
    expect(s.position.y).toBeCloseTo(GROUND, 2)
    for (let i = 1; i < heights.length; i++) expect(Math.abs(heights[i]! - heights[i - 1]!)).toBeLessThan(0.12)
  })

  it('steps sideways out of the doorway once clear of the body', () => {
    const s = cabin(spec.outer.right + 0.4, 0.5, GROUND)
    expect(walk(s, openAll(), 0, -1, 1).out).toBe(true)
  })

  it('climbs in from the ground, smoothly, onto the floor', () => {
    const doors = openAll()
    const feet = { x: spec.outer.right + 0.4, y: GROUND, z: 0.5 }
    expect(enteringOpening(spec, doors, feet, -0.05, 0)).toBe(SIDE)
    // Walking along the body, or away from it: not in.
    expect(enteringOpening(spec, doors, feet, 0, 0.05)).toBe(-1)
    expect(enteringOpening(spec, new Doors(spec), feet, -0.05, 0)).toBe(-1)
    const s = cabin(feet.x, feet.z, GROUND)
    const { out, heights } = walk(s, doors, -1, 0, 1)
    expect(out).toBe(false)
    expect(s.position.y).toBeCloseTo(spec.floor)
    for (let i = 1; i < heights.length; i++) expect(Math.abs(heights[i]! - heights[i - 1]!)).toBeLessThan(0.12)
  })
})

describe('reach', () => {
  it('finds the door from outside and inside, the helm from the front of the room', () => {
    expect(doorInReach(spec, spec.outer.right + 0.8, 0.5, false)).toBe(SIDE)
    expect(doorInReach(spec, 0, spec.outer.rear + 0.8, false)).toBe(REAR)
    expect(doorInReach(spec, 0, 6, false)).toBe(-1)
    expect(doorInReach(spec, 0.3, 0.5, true)).toBe(SIDE)
    expect(helmInReach(spec, 0, spec.min.z + CABIN_RADIUS)).toBe(true)
    expect(helmInReach(spec, 0, 1.4)).toBe(false)
  })
})

describe('cabin use', () => {
  it('offers the side door beside it, the helm at the front, never closing the door the walker stands in', () => {
    const shut = new Doors(spec)
    expect(cabinUse(spec, shut, 0.4, 0.6)).toEqual({ kind: 'door', opening: SIDE })
    expect(cabinUse(spec, shut, -0.05, spec.min.z + CABIN_RADIUS)).toEqual({ kind: 'helm' })
    expect(cabinUse(spec, openAll(), spec.outer.right, 0.5)).toBeNull()
  })
})

describe('floor', () => {
  it('covers the room but none of the furniture standing on it', () => {
    const plates = floorPlates(spec)
    const at = (x: number, z: number) => plates.some((p) => Math.abs(x - p.center.x) < p.size.x / 2 && Math.abs(z - p.center.z) < p.size.z / 2)
    expect(at(0.2, 0.5)).toBe(true)
    expect(at(0.3, -1)).toBe(true)
    for (const o of spec.obstacles) expect(at(o.center.x, o.center.z)).toBe(false)
    for (const p of plates) expect(p.center.y + p.size.y / 2).toBeLessThan(spec.floor)
  })
})

describe('body skin', () => {
  it('leaves no face across the van\'s room, and the doorways open', () => {
    const panels = shellPanels(VEHICLES.van4x4.spec.body, openingHoles(spec))
    const inside = (p: Panel, x: number, y: number, z: number) => {
      const [u, v] = PLANE_AXES[p.axis]
      const pt = { x, y, z }
      return Math.abs(pt[p.axis] - p.at) < 1e-3 && pt[u] > p.rect.u0 && pt[u] < p.rect.u1 && pt[v] > p.rect.v0 && pt[v] < p.rect.v1
    }
    // Knee height in the room, and the cab's back: nothing across.
    expect(panels.some((p) => p.axis === 'y' && p.at > spec.floor && p.at < spec.ceiling && inside(p, 0, p.at, 0.5))).toBe(false)
    expect(panels.some((p) => p.axis === 'z' && p.at > spec.min.z && p.at < spec.max.z && inside(p, 0, 1, p.at))).toBe(false)
    expect(panels.some((p) => inside(p, spec.outer.right, 0.8, 0.5))).toBe(false)
    expect(panels.some((p) => inside(p, spec.outer.right, 0.8, 2.5))).toBe(true)
  })

  it('opens the caravan\'s room onto its upper deck', () => {
    const caravan = TRAILERS.caravan.spec
    const panels = shellPanels(caravan.body, openingHoles(caravan.interior!))
    const front = caravan.interior!.min.z - 0.05
    expect(panels.some((p) => p.axis === 'z' && Math.abs(p.at - front) < 0.1 && p.rect.v0 < 1.5 && p.rect.v1 > 1.5)).toBe(false)
  })
})

describe('caravan', () => {
  const room = TRAILERS.caravan.spec.interior!
  const doors = (): Doors => {
    const d = new Doors(room)
    d.toggle(0)
    d.step(DOOR_TIME)
    return d
  }
  const ground = room.floor - 0.9
  const inside = (x: number, z: number): CabinState => ({ ...createWalkState({ x, y: room.floor, z }), ground })

  it('lets the walker in and out by its door', () => {
    const feet = { x: room.outer.right + 0.4, y: ground, z: 2.2 }
    expect(enteringOpening(room, doors(), feet, -0.05, 0)).toBe(0)
    const s = inside(0, 2.2)
    let out = false
    for (let i = 0; i < 120 && !out; i++) out = moveCabin(s, { x: 0.05, y: 0, z: 0 }, room, doors())
    expect(out).toBe(true)
  })

  it('never lets the walker out through the open leaf, at the doorway\'s hinged end', () => {
    const d = doors()
    const s = { ...inside(room.outer.right + 0.4, 2.2), ground }
    s.position.y = ground
    for (let i = 0; i < 60; i++) expect(moveCabin(s, { x: 0, y: 0, z: 0.05 }, room, d)).toBe(false)
    expect(s.position.z).toBeLessThan(2.6 - 0.3)
  })

  it('has a room clear of furniture from the door to the lounge', () => {
    const s = inside(room.max.x - 0.3, 2.2)
    let out = false
    for (let i = 0; i < 60; i++) out ||= moveCabin(s, { x: -0.05, y: 0, z: 0 }, room, new Doors(room))
    expect(out).toBe(false)
    expect(s.position.x).toBeLessThan(0)
  })
})

describe('leaf colliders', () => {
  it('sit on the leaves, closed just out of the body', () => {
    const side = spec.openings[SIDE]!
    const pose = leafPose(spec, side, side.leaves[0]!, 0, { x: 0, z: 0, rotY: 0, width: 0 })
    const box = leafBox(side, pose, { x: 0, y: 0, z: 0, rotY: 0 })
    expect(box.x).toBeGreaterThan(spec.outer.right)
    expect(box.z).toBeCloseTo((side.from + side.to) / 2)
  })
})

describe('cab', () => {
  it('lets the walker past the driver\'s seat to the wheel', () => {
    const s = cabin(0.3, 0.5)
    walk(s, new Doors(spec), 0, -1, 2)
    expect(s.position.z).toBeCloseTo(spec.min.z + CABIN_RADIUS)
    expect(cabinUse(spec, new Doors(spec), 0.02, -0.85)).toEqual({ kind: 'helm' })
  })
})

describe('switches', () => {
  it('turn the hob on and off from in front of it, in both fit-outs', () => {
    for (const room of [spec, TRAILERS.caravan.spec.interior!]) {
      const d = new Doors(room)
      const i = room.switches!.findIndex((s) => s.id === 'hob')
      const at = room.switches![i]!.at
      expect(cabinUse(room, d, at.x, at.z)).toEqual({ kind: 'switch', index: i })
      d.flip(i)
      expect(d.on[i]).toBe(true)
    }
  })

  it('stand where the walker can reach them', () => {
    for (const room of [spec, TRAILERS.caravan.spec.interior!])
      for (const s of room.switches!) {
        const c = cabin(s.at.x, s.at.z)
        moveCabin(c, { x: 0, y: 0, z: 0 }, room, new Doors(room))
        expect(Math.hypot(c.position.x - s.at.x, c.position.z - s.at.z)).toBeLessThan(s.reach)
      }
  })
})

describe('caravan frame', () => {
  it('runs under the living box floor, none of it under the upper deck', () => {
    const caravan = TRAILERS.caravan.spec
    const { rails } = buildFrameLayout(caravan)
    const room = caravan.interior!
    for (const r of rails) {
      expect(r.center.y + r.size[1] / 2).toBeLessThan(room.floor)
      expect(r.center.z - r.size[2] / 2).toBeGreaterThanOrEqual(room.min.z - 0.1)
    }
  })
})

describe('shower and folding seats', () => {
  const lounge = FITOUT_LAYOUTS.van4x4!.find((l) => l.id === 'lounge')!.interior
  const walkIn = (room: typeof spec, doors: Doors, from: { x: number; z: number }, dx: number, dz: number): CabinState => {
    const s = { ...createWalkState({ x: from.x, y: room.floor, z: from.z }), ground: GROUND } as CabinState
    for (let i = 0; i < 120; i++) moveCabin(s, { x: dx * 0.05, y: 0, z: dz * 0.05 }, room, doors)
    return s
  }

  it('keeps the walker out of the shower while its door is shut, lets him in once open', () => {
    const door = spec.fixtures![0]!
    const z = (door.pivot.z + door.end.z) / 2
    const shut = new Doors(spec)
    expect(walkIn(spec, shut, { x: 0, z }, -1, 0).position.x).toBeGreaterThan(door.pivot.x)
    const open = new Doors(spec)
    open.fixtureProgress[0] = 1
    expect(walkIn(spec, open, { x: 0, z }, -1, 0).position.x).toBeLessThan(door.pivot.x - 0.2)
  })

  it('never lets the walker through the table or the bed between the benches', () => {
    const s = walkIn(lounge, new Doors(lounge), { x: 0.2, z: 1.5 }, 0, 1)
    expect(s.position.z).toBeLessThan(1.75)
  })
})
