import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { Euler, Matrix4, Quaternion, Vector3, type Group } from 'three'
import { inputManager, type InputFrame } from '@/game/input'
import { cabinClimb, cabinUse, doorInReach, enteringOpening, moveCabin, type CabinState } from '@/game/interior'
import { WALKER_COLLIDER_GROUPS, WALKER_QUERY_GROUPS } from '@/game/physics/groups'
import {
  DEFAULT_WALK_SETTINGS,
  applyWalkMove,
  createWalkState,
  driverEye,
  exitSpots,
  nearestInReach,
  walkIntent,
  type Bounds,
  type VehiclePose,
} from '@/game/player'
import { VEHICLES, VEHICLE_IDS, bodyBounds, headingOf, type VehicleId } from '@/game/vehicle'
import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { useDebugStore } from '@/state/debugStore'
import { INTERIOR_HOSTS, interiorDoors, interiorOf, type InteriorHost } from '@/state/interiorStore'
import { trailerViews } from '@/scene/trailer/trailerViews'
import { usePlayerStore, type FootTarget } from '@/state/playerStore'
import { useVehicleStore } from '@/state/vehicleStore'

const MAX_DT = 0.1
/** Capsule: 1.8 m tall overall. */
const RADIUS = 0.3
const HALF_HEIGHT = 0.6
const CENTER_HEIGHT = HALF_HEIGHT + RADIUS
/** Below the ground by more than this, the walker fell through: put it back on top. */
const FALL_RESCUE_DEPTH = 2
/** Exit spots are searched for ground from this high above the chassis. */
const EXIT_RAY_HEIGHT = 3
const DEG = Math.PI / 180

const UP = new Vector3(0, 1, 0)

const BOUNDS = Object.fromEntries(VEHICLE_IDS.map((id) => [id, bodyBounds(VEHICLES[id].spec)])) as Record<VehicleId, Bounds>

interface Props {
  chassisRefs: Record<VehicleId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * First-person walker: a capsule moved by Rapier's character controller (slopes,
 * steps, vehicles and lab blocks block it). E gets in the nearest vehicle within
 * reach, or out of the driven one. E opens and closes a vehicle's doors; through an open doorway the
 * walker steps into its room and walks there in chassis space (see `moveCabin`), riding along with the
 * body. Seen as a mannequin from the fly and map views.
 */
export const Walker = ({ chassisRefs, groundAt }: Props) => {
  const camera = useThree((s) => s.camera)
  const { world, rapier } = useRapier()
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const state = useRef(createWalkState({ x: 0, y: 0, z: 0 }))
  /** The walk state inside a vehicle's room, chassis space; null outside. */
  const cabin = useRef<CabinState | null>(null)
  /** E was down last frame: a door toggles once per press. */
  const useHeld = useRef(false)
  const bodyRef = useRef<Group>(null)
  // Read by the E handler, subscribed once: always the current map's.
  const groundRef = useRef(groundAt)
  groundRef.current = groundAt
  const kcc = useRef<{ controller: ReturnType<typeof world.createCharacterController>; collider: ReturnType<typeof world.createCollider> } | null>(null)
  const tmp = useMemo(
    () => ({
      position: new Vector3(),
      quaternion: new Quaternion(),
      poses: VEHICLE_IDS.map((id) => ({ id, bounds: BOUNDS[id], pose: { position: { x: 0, y: 0, z: 0 }, heading: 0 } as VehiclePose })),
      /** The poses of the vehicles on the map: a map may mount only some of them. */
      mounted: [] as { id: VehicleId; bounds: Bounds; pose: VehiclePose }[],
      inverse: new Matrix4(),
      local: new Vector3(),
      dir: new Vector3(),
      frame: new Quaternion(),
      look: new Quaternion(),
      euler: new Euler(0, 0, 0, 'YXZ'),
    }),
    [],
  )

  useEffect(() => {
    const collider = world.createCollider(
      rapier.ColliderDesc.capsule(HALF_HEIGHT, RADIUS).setCollisionGroups(WALKER_COLLIDER_GROUPS).setTranslation(0, -1000, 0),
    )
    const controller = world.createCharacterController(0.02)
    controller.enableAutostep(0.4, 0.2, false)
    controller.enableSnapToGround(0.35)
    controller.setMaxSlopeClimbAngle(50 * DEG)
    controller.setMinSlopeSlideAngle(40 * DEG)
    controller.setApplyImpulsesToDynamicBodies(false)
    kcc.current = { controller, collider }
    return () => {
      kcc.current = null
      world.removeCharacterController(controller)
      world.removeCollider(collider, false)
    }
  }, [world, rapier])

  // Back in the driver's seat on respawn and on a new map.
  useEffect(() => usePlayerStore.getState().setMode('driving'), [respawnToken])

  /** Fills `tmp.poses` from the interpolated chassis poses. */
  const readPoses = (): void => {
    tmp.mounted.length = 0
    for (const p of tmp.poses) {
      const chassis = chassisRefs[p.id].current
      if (!chassis) continue
      tmp.mounted.push(p)
      chassis.updateWorldMatrix(true, false)
      tmp.position.setFromMatrixPosition(chassis.matrixWorld)
      tmp.quaternion.setFromRotationMatrix(chassis.matrixWorld)
      p.pose.position.x = tmp.position.x
      p.pose.position.y = tmp.position.y
      p.pose.position.z = tmp.position.z
      p.pose.heading = headingOf(tmp.quaternion)
    }
  }

  /** Ground height under a point, from the colliders (lab blocks, ramps), else the height function. */
  const groundUnder = (x: number, z: number, fromY: number): number => {
    const ray = new rapier.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 })
    const fallback = groundRef.current(x, z)
    const hit = world.castRay(ray, Math.max(fromY - fallback + 1, 1), true, rapier.QueryFilterFlags.EXCLUDE_SENSORS, WALKER_QUERY_GROUPS)
    return hit ? fromY - hit.timeOfImpact : fallback
  }

  const isFree = (x: number, feetY: number, z: number): boolean => {
    const k = kcc.current
    const shape = new rapier.Capsule(HALF_HEIGHT, RADIUS)
    const hit = world.intersectionWithShape(
      { x, y: feetY + CENTER_HEIGHT, z },
      { x: 0, y: 0, z: 0, w: 1 },
      shape,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      WALKER_QUERY_GROUPS,
      k?.collider,
    )
    return !hit
  }

  const getOut = (): void => {
    const id = useVehicleStore.getState().active
    readPoses()
    const { pose, bounds } = tmp.poses.find((p) => p.id === id)!
    const fromY = pose.position.y + EXIT_RAY_HEIGHT
    const spots = exitSpots(pose, bounds, driverEye(VEHICLES[id].spec)).map((s) => ({ ...s, y: groundUnder(s.x, s.z, fromY) + 0.05 }))
    const spot = spots.find((s) => isFree(s.x, s.y, s.z)) ?? spots[0]!
    state.current = createWalkState(spot, pose.heading, 0)
    useVehicleStore.getState().park()
    usePlayerStore.getState().setMode('onFoot')
  }

  const getIn = (): void => {
    readPoses()
    const p = state.current.position
    const id = nearestInReach(tmp.mounted, p.x, p.z)
    if (!id) return
    useVehicleStore.getState().setActive(id)
    usePlayerStore.getState().setMode('driving')
  }

  /** Chassis pose of `id` (a vehicle or a trailer) read into `tmp.quaternion` and `tmp.inverse`. Null when not mounted. */
  const chassisFrame = (id: InteriorHost): Group | null => {
    const chassis = id in chassisRefs ? chassisRefs[id as VehicleId].current : trailerViews[id as keyof typeof trailerViews]
    if (!chassis) return null
    chassis.updateWorldMatrix(true, false)
    tmp.quaternion.setFromRotationMatrix(chassis.matrixWorld)
    tmp.inverse.copy(chassis.matrixWorld).invert()
    return chassis
  }

  /** Steps from the ground into vehicle `id`'s room: same place, same view, now in chassis space. */
  const board = (id: InteriorHost, local: Vector3): void => {
    const s = state.current
    const heading = headingOf(tmp.quaternion)
    const c = Math.cos(heading)
    const n = Math.sin(heading)
    const v = s.velocity
    cabin.current = { ...createWalkState(local, s.yaw - heading, s.pitch), ground: local.y }
    cabin.current.velocity.x = v.x * c - v.z * n
    cabin.current.velocity.z = v.x * n + v.z * c
    kcc.current?.collider.setTranslation({ x: 0, y: -1000, z: 0 })
    usePlayerStore.getState().setAboard(id)
  }

  /** Steps out of the room onto the ground: back in world space, where the cabin walk left the walker. */
  const alight = (chassis: Group, c: CabinState): void => {
    tmp.position.set(c.position.x, c.position.y, c.position.z).applyMatrix4(chassis.matrixWorld)
    const heading = headingOf(tmp.quaternion)
    const s = createWalkState(tmp.position, heading + c.yaw, c.pitch)
    const cos = Math.cos(heading)
    const sin = Math.sin(heading)
    s.velocity.x = c.velocity.x * cos + c.velocity.z * sin
    s.velocity.z = -c.velocity.x * sin + c.velocity.z * cos
    state.current = s
    cabin.current = null
    usePlayerStore.getState().setAboard(null)
  }

  /** From inside, at the helm: in the driver's seat without getting out. */
  const takeHelm = (id: VehicleId): void => {
    cabin.current = null
    useVehicleStore.getState().setActive(id)
    usePlayerStore.getState().setMode('driving')
  }

  /**
   * The view inside: feet and look in chassis space, carried by the body. In a doorway the view's up
   * blends from the world's (on the ground) to the body's (on the floor): no jolt on a tilted vehicle.
   */
  const cabinView = (chassis: Group, c: CabinState, climb: number): void => {
    tmp.frame.setFromAxisAngle(UP, headingOf(tmp.quaternion)).slerp(tmp.quaternion, climb)
    tmp.position.set(c.position.x, c.position.y, c.position.z).applyMatrix4(chassis.matrixWorld)
    tmp.dir.set(0, DEFAULT_WALK_SETTINGS.eyeHeight, 0).applyQuaternion(tmp.frame)
    camera.position.copy(tmp.position).add(tmp.dir)
    tmp.euler.set(c.pitch, c.yaw, 0, 'YXZ')
    camera.quaternion.copy(tmp.frame).multiply(tmp.look.setFromEuler(tmp.euler))
  }

  /** A frame inside vehicle `id`'s room: walk, step out through a doorway, or use what is in reach. */
  const cabinStep = (id: InteriorHost, frame: InputFrame, dt: number, pressed: boolean): void => {
    const chassis = chassisFrame(id)
    const c = cabin.current
    const spec = interiorOf(id)
    const doors = interiorDoors[id]
    if (!chassis || !c || !spec || !doors) {
      usePlayerStore.getState().setAboard(null)
      return
    }
    // No jumping under the roof.
    frame.vertical = 0
    const desired = walkIntent(c, frame, DEFAULT_WALK_SETTINGS, dt)
    if (moveCabin(c, desired, spec, doors)) {
      alight(chassis, c)
      return
    }
    cabinView(chassis, c, cabinClimb(spec, c.position.x, c.position.z))
    const use = cabinUse(spec, doors, c.position.x, c.position.z)
    const { setTarget } = usePlayerStore.getState()
    if (!use) setTarget(null)
    // Only a vehicle has a helm.
    else if (use.kind === 'helm') setTarget({ kind: 'helm', vehicle: id as VehicleId })
    else if (use.kind === 'switch') setTarget({ kind: 'switch', vehicle: id, fixture: spec.switches![use.index]!.id, on: doors.on[use.index]! })
    else setTarget({ kind: 'door', vehicle: id, opening: spec.openings[use.opening]!.id, open: doors.open[use.opening]! })
    if (!pressed || !use) return
    if (use.kind === 'helm') takeHelm(id as VehicleId)
    else if (use.kind === 'switch') doors.flip(use.index)
    else doors.toggle(use.opening)
  }

  /**
   * On foot outside: steps into a room through an open doorway when walking into it, else offers the
   * doors in reach to E. Returns true once aboard.
   */
  const outsideRooms = (desired: Vector3 | { x: number; z: number }, pressed: boolean): boolean => {
    const p = state.current.position
    let target: FootTarget | null = null
    for (const id of INTERIOR_HOSTS) {
      const spec = interiorOf(id)!
      const doors = interiorDoors[id]!
      if (!chassisFrame(id)) continue
      tmp.local.set(p.x, p.y, p.z).applyMatrix4(tmp.inverse)
      if (tmp.local.y < spec.floor - 2.5 || tmp.local.y > spec.ceiling) continue
      tmp.dir.set(desired.x, 0, desired.z).transformDirection(tmp.inverse)
      if (enteringOpening(spec, doors, tmp.local, tmp.dir.x, tmp.dir.z) >= 0) {
        board(id, tmp.local)
        return true
      }
      const i = doorInReach(spec, tmp.local.x, tmp.local.z, false)
      if (i < 0 || target) continue
      if (pressed) doors.toggle(i)
      target = { kind: 'door', vehicle: id, opening: spec.openings[i]!.id, open: doors.open[i]! }
    }
    usePlayerStore.getState().setTarget(target)
    return false
  }

  useEffect(
    () =>
      inputManager.onAction((action) => {
        if (action !== 'interact' || useDebugStore.getState().cameraMode !== 'player') return
        const { mode, aboard } = usePlayerStore.getState()
        if (mode === 'driving') getOut()
        else if (!aboard) getIn()
      }),
    // The handlers only read refs and stores.
    [],
  )

  useFrame((_, delta) => {
    const { mode, nearby, setNearby, aboard } = usePlayerStore.getState()
    const cameraMode = useDebugStore.getState().cameraMode
    const onFoot = mode === 'onFoot'
    const s = state.current
    const body = bodyRef.current
    if (body) {
      body.visible = onFoot && cameraMode !== 'player'
      const c = cabin.current
      const chassis = aboard && body.visible && c ? chassisFrame(aboard) : null
      if (chassis && c) {
        body.position.set(c.position.x, c.position.y, c.position.z).applyMatrix4(chassis.matrixWorld)
        body.rotation.y = headingOf(tmp.quaternion) + c.yaw
      } else {
        body.position.set(s.position.x, s.position.y, s.position.z)
        body.rotation.y = s.yaw
      }
    }
    const k = kcc.current
    // Frozen while the fly or map camera is on.
    if (!onFoot || cameraMode !== 'player' || !k) return

    const dt = Math.min(delta, MAX_DT)
    const frame = inputManager.consumeFrame()
    const pressed = frame.use && !useHeld.current
    useHeld.current = frame.use
    if (aboard) {
      cabinStep(aboard, frame, dt, pressed)
      return
    }
    const desired = walkIntent(s, frame, DEFAULT_WALK_SETTINGS, dt)
    const p = s.position
    k.collider.setTranslation({ x: p.x, y: p.y + CENTER_HEIGHT, z: p.z })
    k.controller.computeColliderMovement(k.collider, desired, rapier.QueryFilterFlags.EXCLUDE_SENSORS, WALKER_QUERY_GROUPS)
    applyWalkMove(s, desired, k.controller.computedMovement(), k.controller.computedGrounded(), dt)
    const ground = groundAt(p.x, p.z)
    if (p.y < ground - FALL_RESCUE_DEPTH) {
      p.y = ground + 0.05
      s.velocity.y = 0
    }
    k.collider.setTranslation({ x: p.x, y: p.y + CENTER_HEIGHT, z: p.z })
    if (outsideRooms(desired, pressed)) {
      cabinStep(usePlayerStore.getState().aboard!, inputManager.consumeFrame(), 0, false)
      return
    }

    camera.position.set(p.x, p.y + DEFAULT_WALK_SETTINGS.eyeHeight, p.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')

    readPoses()
    const reach = nearestInReach(tmp.mounted, p.x, p.z)
    if (reach !== nearby) setNearby(reach)
  })

  return (
    <group ref={bodyRef} visible={false}>
      <HumanSilhouette position={[0, 0, 0]} />
    </group>
  )
}
