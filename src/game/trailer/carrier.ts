import { RigidBodyType, type RigidBody } from '@dimforge/rapier3d-compat'
import { rotateByQuat, type Quat, type Vec3 } from '@/game/core/math'
import { strappedGroups } from '@/game/physics/groups'
import type { VehicleSpec } from '@/game/vehicle'
import type { TrailerSpec } from './trailerConfig'

/** A pose in some frame: position and rotation. */
export interface Placement {
  position: Vec3
  rotation: Quat
}

/** Slack across the deck's edges for a wheel's center, in meters: half a tire hanging over still counts. */
const DECK_EDGE = 0.2
/** Highest a vehicle's chassis origin rides above the deck it stands on, in meters. */
const DECK_RIDE = 2.5

const scratch: Vec3 = { x: 0, y: 0, z: 0 }
const local: Vec3 = { x: 0, y: 0, z: 0 }
const inverse: Quat = { x: 0, y: 0, z: 0, w: 1 }

const conjugate = (q: Quat, out: Quat): Quat => {
  out.x = -q.x
  out.y = -q.y
  out.z = -q.z
  out.w = q.w
  return out
}

/** `a` · `b`, written into `out` (which may be neither). */
const multiply = (a: Quat, b: Quat, out: Quat): Quat => {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
  out.w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  out.x = x
  out.y = y
  out.z = z
  return out
}

/** World point `p` in the frame of `frame`, written into `out`. */
const toFrame = (frame: Placement, p: Vec3, out: Vec3): Vec3 => {
  scratch.x = p.x - frame.position.x
  scratch.y = p.y - frame.position.y
  scratch.z = p.z - frame.position.z
  return rotateByQuat(conjugate(frame.rotation, inverse), scratch, out)
}

/** Point `p` of the frame of `frame` in the world, written into `out`. */
const fromFrame = (frame: Placement, p: Vec3, out: Vec3): Vec3 => {
  rotateByQuat(frame.rotation, p, out)
  out.x += frame.position.x
  out.y += frame.position.y
  out.z += frame.position.z
  return out
}

/**
 * Whether a vehicle stands on a carrier's deck: every wheel (each axle's ends, at the chassis
 * origin's height) over a deck volume, the chassis riding above it. `trailer` and `vehicle`: their
 * chassis poses (world). False for a trailer that carries no vehicles.
 */
export const onDeck = (trailer: TrailerSpec, trailerPose: Placement, vehicle: VehicleSpec, vehiclePose: Placement): boolean => {
  const deck = trailer.carrier?.deck
  if (!deck) return false
  for (const axle of vehicle.axles) {
    for (const side of [-1, 1]) {
      local.x = (side * vehicle.track) / 2
      local.y = 0
      local.z = axle.z
      fromFrame(vehiclePose, local, local)
      toFrame(trailerPose, local, local)
      let over = false
      for (const i of deck) {
        const { halfExtents: h, center: c } = trailer.body[i]!
        const top = c.y + h.y
        if (
          Math.abs(local.x - c.x) <= h.x + DECK_EDGE &&
          Math.abs(local.z - c.z) <= h.z &&
          local.y >= top &&
          local.y <= top + DECK_RIDE
        ) {
          over = true
          break
        }
      }
      if (!over) return false
    }
  }
  return true
}

/** A strapped wheel, trailer chassis space: where its strap goes over the tire. */
export interface StrapPoint {
  /** Hub center. */
  x: number
  y: number
  z: number
  radius: number
  /** The wheel's heading about +Y relative to the trailer, in radians. */
  yaw: number
  /** How far below the hub the deck is under the strap's front and back legs, in meters. */
  drop: [number, number]
}

/** What `strapPoints` needs of a vehicle: its spec, and where its hubs are. */
export interface StrappableSim {
  spec: VehicleSpec
  chassis: RigidBody
  wheelStates: readonly unknown[]
  hubPosition(i: number, out: Vec3): Vec3
}

/** The trailer's surface under a world point, going down: its world height, or null when nothing is under it. */
export type DeckProbe = (x: number, y: number, z: number) => number | null

/** Clearance of a strap's legs ahead of and behind the tire, in meters. */
const LEG_GAP = 0.02
const hubWorld: Vec3 = { x: 0, y: 0, z: 0 }
const along: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * Where a vehicle's straps go, one per wheel, in the trailer's chassis space: over each tire as the
 * simulation left it, each leg down to whatever part of the trailer is under it (`deck`).
 */
export const strapPoints = (trailerPose: Placement, sim: StrappableSim): StrapPoint[] => {
  const q = sim.chassis.rotation()
  // The vehicle's rear axis in the world, and seen from the trailer.
  rotateByQuat(q, { x: 0, y: 0, z: 1 }, along)
  const dir = rotateByQuat(conjugate(trailerPose.rotation, inverse), along, { x: 0, y: 0, z: 0 })
  const yaw = Math.atan2(dir.x, dir.z)
  const r = sim.spec.wheelRadius
  return sim.wheelStates.map((_, i) => {
    sim.hubPosition(i, hubWorld)
    const hub = toFrame(trailerPose, hubWorld, { x: 0, y: 0, z: 0 })
    return { x: hub.x, y: hub.y, z: hub.z, radius: r, yaw, drop: [r, r] as [number, number] }
  })
}

/** Measures each strap leg's drop to the trailer under it (`deck`, world), the hubs at `sim`'s. */
export const measureDrops = (points: StrapPoint[], sim: StrappableSim, deck: DeckProbe): void => {
  rotateByQuat(sim.chassis.rotation(), { x: 0, y: 0, z: 1 }, along)
  points.forEach((p, i) => {
    sim.hubPosition(i, hubWorld)
    const reach = p.radius + LEG_GAP
    for (const [k, side] of [
      [0, -1],
      [1, 1],
    ] as const) {
      const y = deck(hubWorld.x + along.x * side * reach, hubWorld.y, hubWorld.z + along.z * side * reach)
      if (y !== null) p.drop[k] = Math.max(0.05, hubWorld.y - y)
    }
  })
}

/** A vehicle strapped on a carrier: frozen in place on the deck, its weight the trailer's. */
export interface StrappedVehicle<Id> {
  id: Id
  bodies: readonly RigidBody[]
  /** Each body's pose in the trailer's chassis space. */
  placements: Placement[]
  /** Each body's colliders' collision groups before strapping, restored on release. */
  groups: number[][]
  /** In kg, its load included. */
  mass: number
  /** Its center of mass, in the trailer's chassis space. */
  center: Vec3
  /** Its wheels, strapped down. */
  straps: StrapPoint[]
}

/**
 * Straps a vehicle (its `bodies`, the chassis first) on the trailer's chassis `trailer`: each body
 * turns kinematic, carried along by `follow` at its pose relative to the deck. No physics left to
 * jitter: nothing is simulated for it until released. It stops touching trailers (its deck first);
 * anything else still bumps into it.
 */
export const strapVehicle = <Id>(id: Id, bodies: readonly RigidBody[], mass: number, trailer: RigidBody, straps: StrapPoint[] = []): StrappedVehicle<Id> => {
  const frame = { position: trailer.translation(), rotation: trailer.rotation() }
  const placements = bodies.map((b) => ({
    position: toFrame(frame, b.translation(), { x: 0, y: 0, z: 0 }),
    rotation: multiply(conjugate(frame.rotation, { x: 0, y: 0, z: 0, w: 1 }), b.rotation(), { x: 0, y: 0, z: 0, w: 1 }),
  }))
  const groups = bodies.map((b) => {
    const out: number[] = []
    for (let i = 0; i < b.numColliders(); i++) {
      const c = b.collider(i)
      out.push(c.collisionGroups())
      c.setCollisionGroups(strappedGroups(c.collisionGroups()))
    }
    return out
  })
  for (const b of bodies) {
    b.setLinvel(ZERO, false)
    b.setAngvel(ZERO, false)
    b.setBodyType(RigidBodyType.KinematicPositionBased, true)
  }
  const center = toFrame(frame, bodies[0]!.worldCom(), { x: 0, y: 0, z: 0 })
  return { id, bodies, placements, groups, mass, center, straps }
}

const pose: Placement = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
const at: Vec3 = { x: 0, y: 0, z: 0 }
const turn: Quat = { x: 0, y: 0, z: 0, w: 1 }

/** Moves a strapped vehicle's bodies with the trailer's chassis, after the world stepped. */
export const followTrailer = (strapped: StrappedVehicle<unknown>, trailer: RigidBody): void => {
  Object.assign(pose.position, trailer.translation())
  Object.assign(pose.rotation, trailer.rotation())
  for (let i = 0; i < strapped.bodies.length; i++) {
    const p = strapped.placements[i]!
    const b = strapped.bodies[i]!
    b.setTranslation(fromFrame(pose, p.position, at), true)
    b.setRotation(multiply(pose.rotation, p.rotation, turn), true)
  }
}

/** Unstraps a vehicle: dynamic again, moving with the deck, touching trailers again. */
export const releaseVehicle = (strapped: StrappedVehicle<unknown>, trailer: RigidBody): void => {
  const v = trailer.linvel()
  const w = trailer.angvel()
  const com = trailer.worldCom()
  for (let i = 0; i < strapped.bodies.length; i++) {
    const b = strapped.bodies[i]!
    b.setBodyType(RigidBodyType.Dynamic, true)
    const groups = strapped.groups[i]!
    for (let j = 0; j < groups.length && j < b.numColliders(); j++) b.collider(j).setCollisionGroups(groups[j]!)
    // The deck's velocity at the body: its own plus the spin's.
    const p = b.translation()
    const r = { x: p.x - com.x, y: p.y - com.y, z: p.z - com.z }
    b.setLinvel({ x: v.x + w.y * r.z - w.z * r.y, y: v.y + w.z * r.x - w.x * r.z, z: v.z + w.x * r.y - w.y * r.x }, true)
    b.setAngvel(w, true)
  }
}

const ZERO = { x: 0, y: 0, z: 0 }
