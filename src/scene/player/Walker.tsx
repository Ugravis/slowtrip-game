import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { Euler, Matrix4, Quaternion, Vector3, type Group, type PerspectiveCamera } from 'three'
import { inputManager, type InputFrame } from '@/game/input'
import { cabinClimb, cabinUse, doorInReach, enteringOpening, moveCabin, type CabinState } from '@/game/interior'
import { WALKER_COLLIDER_GROUPS, WALKER_QUERY_GROUPS } from '@/game/physics/groups'
import {
  DEFAULT_WALK_SETTINGS,
  applyWalkMove,
  createHeadBob,
  createWalkState,
  driverEye,
  exitSpots,
  nearestDoor,
  nearestInReach,
  updateHeadBob,
  walkIntent,
  type Bounds,
  type HeadBobOffset,
  type WalkState,
  type VehiclePose,
} from '@/game/player'
import { VEHICLE_UNITS, bodyBounds, headingOf, type VehicleUnitId } from '@/game/vehicle'
import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { DOOR_HOSTS, bodyDoors, driverDoors } from '@/state/bodyDoorStore'
import { useDebugStore } from '@/state/debugStore'
import { INTERIOR_HOSTS, interiorDoors, interiorOf, type InteriorHost } from '@/state/interiorStore'
import { trailerViews } from '@/scene/trailer/trailerViews'
import { flyStart, usePlayerStore, walkerMotion, type FootTarget } from '@/state/playerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { vehicleSpecs } from '@/state/liveSpecs'

const MAX_DT = 0.1
/** Capsule: 1.8 m tall overall. */
const RADIUS = 0.3
const HALF_HEIGHT = 0.6
const CENTER_HEIGHT = HALF_HEIGHT + RADIUS
/** Crouched capsule: 1.2 m tall overall, the walker goes under what a standing one bumps into. */
const CROUCH_HALF_HEIGHT = 0.3
const CROUCH_CENTER_HEIGHT = CROUCH_HALF_HEIGHT + RADIUS
/** Standing up is checked with the capsule lifted this much off the ground, in meters. */
const STAND_CHECK_LIFT = 0.05
/** Below the ground by more than this, the walker fell through: put it back on top. */
const FALL_RESCUE_DEPTH = 2
/** Exit spots are searched for ground from this high above the chassis. */
const EXIT_RAY_HEIGHT = 3
const DEG = Math.PI / 180
/** Flying, a vehicle is in reach only with the walker's feet this close to its chassis height, in meters. */
const FLY_REACH_HEIGHT = 3

/** Crouched, the walker creeps: Shift does not make it faster. */
const CROUCH_SETTINGS = { ...DEFAULT_WALK_SETTINGS, walkSpeed: 1.6, sprintSpeed: 1.6 }

const UP = new Vector3(0, 1, 0)
const ZERO_MOVE = { x: 0, z: 0 }

const BOUNDS = Object.fromEntries(VEHICLE_UNITS.map((id) => [id, bodyBounds(vehicleSpecs[id])])) as Record<VehicleUnitId, Bounds>

interface Props {
  chassisRefs: Record<VehicleUnitId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * First-person walker: a capsule moved by Rapier's character controller (slopes,
 * steps, vehicles and lab blocks block it). E gets in the nearest vehicle within
 * reach (a door in reach comes first), C out of the driven one; on foot C held crouches, if there is room to stand up when let go. E opens and closes a vehicle's doors; through an open doorway the
 * walker steps into its room and walks there in chassis space (see `moveCabin`), riding along with the
 * body. Seen as a mannequin from the map view.
 *
 * Flying is the walker too: F takes off from where the player stands (out of the seat first), F again
 * lands the walker where the fly camera is, falling if it is in the air. In flight E opens doors and
 * gets in the vehicle in reach, Tab takes the wheel of the next vehicle.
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
  /** Head motion on foot: step bob, landing dip, crouch (see `updateHeadBob`). */
  const bob = useRef(createHeadBob())
  /** C got the walker out of the seat: it crouches only once C was let go. */
  const crouchBlocked = useRef(false)
  /** The capsule's shape: crouched or standing. */
  const capsuleCrouched = useRef(false)
  /** The camera's field of view outside walking, in degrees, and the one last set walking. */
  const fov = useRef({ base: (camera as PerspectiveCamera).fov, set: (camera as PerspectiveCamera).fov })
  const bodyRef = useRef<Group>(null)
  // Read by the E handler, subscribed once: always the current map's.
  const groundRef = useRef(groundAt)
  groundRef.current = groundAt
  const kcc = useRef<{ controller: ReturnType<typeof world.createCharacterController>; collider: ReturnType<typeof world.createCollider> } | null>(null)
  const tmp = useMemo(
    () => ({
      position: new Vector3(),
      quaternion: new Quaternion(),
      poses: VEHICLE_UNITS.map((id) => ({ id, bounds: BOUNDS[id], pose: { position: { x: 0, y: 0, z: 0 }, heading: 0 } as VehiclePose })),
      /** The poses of the vehicles on the map: a map may mount only some of them. */
      mounted: [] as { id: VehicleUnitId; bounds: Bounds; pose: VehiclePose }[],
      inverse: new Matrix4(),
      local: new Vector3(),
      dir: new Vector3(),
      frame: new Quaternion(),
      look: new Quaternion(),
      euler: new Euler(0, 0, 0, 'YXZ'),
      offset: { x: 0, y: 0, roll: 0, fov: 0 } as HeadBobOffset,
      /** Each vehicle's door handles, chassis space (see `atBodyDoor`). */
      handles: Object.fromEntries(DOOR_HOSTS.map((id) => [id, bodyDoors[id]!.doors.map(() => new Vector3())])) as Partial<Record<VehicleUnitId, Vector3[]>>,
    }),
    [],
  )

  useEffect(() => {
    // Disabled: out of the broad phase, the character controller still casts its shape. Enabled, every
    // `setTranslation` would wake the parked bodies its bounding box overlaps, groups or not, each frame.
    const collider = world.createCollider(
      rapier.ColliderDesc.capsule(HALF_HEIGHT, RADIUS).setCollisionGroups(WALKER_COLLIDER_GROUPS).setTranslation(0, -1000, 0).setEnabled(false),
    )
    const controller = world.createCharacterController(0.02)
    controller.enableAutostep(0.4, 0.2, false)
    controller.enableSnapToGround(0.35)
    controller.setMaxSlopeClimbAngle(50 * DEG)
    controller.setMinSlopeSlideAngle(40 * DEG)
    controller.setApplyImpulsesToDynamicBodies(false)
    kcc.current = { controller, collider }
    capsuleCrouched.current = false
    return () => {
      kcc.current = null
      world.removeCharacterController(controller)
      world.removeCollider(collider, false)
    }
  }, [world, rapier])

  // Back in the driver's seat on respawn and on a new map.
  useEffect(() => {
    usePlayerStore.getState().setMode('driving')
    const debug = useDebugStore.getState()
    if (debug.cameraMode === 'fly') debug.setCameraMode('player')
  }, [respawnToken])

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
    const spots = exitSpots(pose, bounds, driverEye(vehicleSpecs[id])).map((s) => ({ ...s, y: groundUnder(s.x, s.z, fromY) + 0.05 }))
    const spot = spots.find((s) => isFree(s.x, s.y, s.z)) ?? spots[0]!
    state.current = createWalkState(spot, pose.heading, 0)
    bob.current = createHeadBob()
    crouchBlocked.current = true
    useVehicleStore.getState().park()
    usePlayerStore.getState().setMode('onFoot')
  }

  const getIn = (): void => {
    readPoses()
    const p = state.current.position
    const id = nearestInReach(tmp.mounted, p.x, p.z)
    if (!id || Math.abs(p.y - tmp.mounted.find((m) => m.id === id)!.pose.position.y) > FLY_REACH_HEIGHT) return
    takeWheel(id)
  }

  /** In the driver's seat of `id`, from the ground or from the air. */
  const takeWheel = (id: VehicleUnitId): void => {
    cabin.current = null
    const doors = bodyDoors[id]
    const driver = driverDoors[id] ?? -1
    if (doors && driver >= 0 && doors.isOpen(driver)) doors.toggle(driver)
    useVehicleStore.getState().setActive(id)
    usePlayerStore.getState().setMode('driving')
    const debug = useDebugStore.getState()
    if (debug.cameraMode === 'fly') debug.setCameraMode('player')
  }

  /** Taking off: out of the seat or the room first, the flight starts where the camera is, looking the same way. */
  const takeOff = (): void => {
    const { mode, aboard } = usePlayerStore.getState()
    if (mode === 'driving') getOut()
    const c = cabin.current
    const chassis = aboard && c ? chassisFrame(aboard) : null
    if (chassis && c) alight(chassis, c)
    cabin.current = null
    usePlayerStore.getState().setAboard(null)
    setCrouch(false)
    tmp.euler.setFromQuaternion(camera.quaternion, 'YXZ')
    flyStart.position.x = camera.position.x
    flyStart.position.y = camera.position.y
    flyStart.position.z = camera.position.z
    flyStart.yaw = tmp.euler.y
    flyStart.pitch = tmp.euler.x
  }

  /** Landing: the walker stands where the fly camera is, and falls from there. */
  const land = (): void => {
    tmp.euler.setFromQuaternion(camera.quaternion, 'YXZ')
    tmp.position.copy(camera.position)
    tmp.position.y -= DEFAULT_WALK_SETTINGS.eyeHeight
    state.current = createWalkState(tmp.position, tmp.euler.y, tmp.euler.x)
    bob.current = createHeadBob()
  }

  /** Chassis pose of `id` (a vehicle or a trailer) read into `tmp.quaternion` and `tmp.inverse`. Null when not mounted. */
  const chassisFrame = (id: InteriorHost): Group | null => {
    const chassis = id in chassisRefs ? chassisRefs[id as VehicleUnitId].current : trailerViews[id as keyof typeof trailerViews]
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


  /**
   * The view inside: feet and look in chassis space, carried by the body. In a doorway the view's up
   * blends from the world's (on the ground) to the body's (on the floor): no jolt on a tilted vehicle.
   */
  const cabinView = (chassis: Group, c: CabinState, climb: number): void => {
    tmp.frame.setFromAxisAngle(UP, headingOf(tmp.quaternion)).slerp(tmp.quaternion, climb)
    tmp.position.set(c.position.x, c.position.y, c.position.z).applyMatrix4(chassis.matrixWorld)
    tmp.dir.set(0, DEFAULT_WALK_SETTINGS.eyeHeight + tmp.offset.y, 0).applyQuaternion(tmp.frame)
    camera.position.copy(tmp.position).add(tmp.dir)
    tmp.euler.set(c.pitch, c.yaw, 0, 'YXZ')
    camera.quaternion.copy(tmp.frame).multiply(tmp.look.setFromEuler(tmp.euler))
    swayCamera()
  }

  /** Crouches or stands up (the store; the capsule follows in `crouchStep`). */
  const setCrouch = (on: boolean): void => {
    const { crouched, setCrouched } = usePlayerStore.getState()
    if (crouched !== on) setCrouched(on)
  }

  /**
   * C held crouches; let go, the walker stands up once there is room above (`free` checks it). No jumping
   * crouched. Returns the walk settings for this frame.
   */
  const crouchStep = (frame: InputFrame, free: () => boolean): typeof DEFAULT_WALK_SETTINGS => {
    if (!frame.crouch) crouchBlocked.current = false
    const want = frame.crouch && !crouchBlocked.current
    const { crouched } = usePlayerStore.getState()
    if (want !== crouched && (want || free())) setCrouch(want)
    // Getting in stands up through the store alone (`setMode`): the capsule catches up here.
    const now = usePlayerStore.getState().crouched
    if (capsuleCrouched.current !== now) {
      kcc.current?.collider.setHalfHeight(now ? CROUCH_HALF_HEIGHT : HALF_HEIGHT)
      capsuleCrouched.current = now
    }
    if (!now) return DEFAULT_WALK_SETTINGS
    frame.vertical = 0
    return CROUCH_SETTINGS
  }

  /** Advances the head motion into `tmp.offset` from the walk state after its move. */
  const stepBob = (s: WalkState, dt: number, grounded = s.grounded): void => {
    walkerMotion.grounded = grounded
    const v = s.velocity
    // Right is +X rotated by yaw (see `walkIntent`).
    const lateral = v.x * Math.cos(s.yaw) - v.z * Math.sin(s.yaw)
    updateHeadBob(bob.current, tmp.offset, dt, Math.hypot(v.x, v.z), lateral, v.y, grounded, usePlayerStore.getState().crouched)
  }

  /** Field of view: the base one plus `add` degrees, written only when it changes. */
  const setFov = (add: number): void => {
    const target = fov.current.base + add
    if (Math.abs(target - fov.current.set) < 0.01) return
    const cam = camera as PerspectiveCamera
    cam.fov = target
    cam.updateProjectionMatrix()
    fov.current.set = target
  }

  /** The step sway, lean and field of view, on top of the eye placed with `tmp.offset.y` included. */
  const swayCamera = (): void => {
    camera.translateX(tmp.offset.x)
    camera.rotateZ(tmp.offset.roll)
    setFov(tmp.offset.fov)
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
    // The room is tall enough to stand up anywhere.
    const settings = crouchStep(frame, () => true)
    frame.vertical = 0
    const desired = walkIntent(c, frame, settings, dt)
    if (moveCabin(c, desired, spec, doors)) {
      alight(chassis, c)
      return
    }
    // The room's floor carries the walker: always on the ground.
    stepBob(c, dt, true)
    cabinView(chassis, c, cabinClimb(spec, c.position.x, c.position.z))
    const use = cabinUse(spec, doors, c.position.x, c.position.z)
    const { setTarget } = usePlayerStore.getState()
    if (!use) setTarget(null)
    // Only a vehicle has a helm.
    else if (use.kind === 'helm') setTarget({ kind: 'helm', vehicle: id as VehicleUnitId })
    else if (use.kind === 'switch') setTarget({ kind: 'switch', vehicle: id, fixture: spec.switches![use.index]!.id, on: doors.on[use.index]! })
    else if (use.kind === 'fixture') setTarget({ kind: 'fixture', vehicle: id, door: spec.fixtures![use.index]!.id, open: doors.fixtureOpen[use.index]! })
    else if (use.kind === 'convert') setTarget({ kind: 'convert', vehicle: id, night: doors.night })
    else setTarget({ kind: 'door', vehicle: id, opening: spec.openings[use.opening]!.id, open: doors.open[use.opening]! })
    if (!pressed || !use) return
    if (use.kind === 'helm') takeWheel(id as VehicleUnitId)
    else if (use.kind === 'switch') doors.flip(use.index)
    else if (use.kind === 'fixture') doors.toggleFixture(use.index)
    else if (use.kind === 'convert') doors.toggleNight()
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

  useEffect(() => {
    const offAction = inputManager.onAction((action) => {
      const cameraMode = useDebugStore.getState().cameraMode
      if (cameraMode === 'map') return
      const { mode, aboard } = usePlayerStore.getState()
      if (action === 'interact') {
        if (mode === 'driving') getOut()
        else if (!aboard) getIn()
      } else if (action === 'getOut') {
        if (mode === 'driving') getOut()
      } else if ((action === 'switchVehicle' || action === 'previousVehicle') && mode === 'onFoot') {
        // On foot or flying, Tab takes the wheel of the next vehicle (driving, the vehicle store switches).
        const { active, fleet } = useVehicleStore.getState()
        const n = fleet.length
        takeWheel(fleet[(fleet.indexOf(active) + (action === 'switchVehicle' ? 1 : -1) + n) % n]!)
      }
    })
    // Every way into or out of the fly view (F, the debug panel) goes through here.
    const offCamera = useDebugStore.subscribe((s, prev) => {
      if (s.cameraMode === prev.cameraMode) return
      if (s.cameraMode === 'fly') takeOff()
      else if (prev.cameraMode === 'fly') land()
    })
    return () => {
      offAction()
      offCamera()
    }
    // The handlers only read refs and stores.
  }, [])

  /**
   * On foot by a body door's handle (poses read): E swings it, unless another target took E. The driver's
   * door, once open, is left out: E then gets in, and the driver shuts it.
   */
  const atBodyDoor = (pressed: boolean): void => {
    const player = usePlayerStore.getState()
    if (player.target) return
    const p = state.current.position
    for (const m of tmp.mounted) {
      const doors = bodyDoors[m.id]
      const handles = tmp.handles[m.id]
      if (!doors || !handles || Math.abs(p.y - m.pose.position.y) > FLY_REACH_HEIGHT) continue
      for (let i = 0; i < handles.length; i++) doors.handle(i, handles[i]!)
      const i = nearestDoor(m.pose, handles, p.x, p.z)
      if (i === null) continue
      if (i === driverDoors[m.id] && doors.isOpen(i)) return
      if (pressed) doors.toggle(i)
      player.setTarget({ kind: 'bodyDoor', vehicle: m.id, door: doors.doors[i]!.id, open: doors.isOpen(i) })
      return
    }
  }

  /** A frame in flight: the walker rides the fly camera, doors and vehicles in reach are offered. */
  const flying = (nearby: VehicleUnitId | null): void => {
    const s = state.current
    const p = s.position
    p.x = camera.position.x
    p.y = camera.position.y - DEFAULT_WALK_SETTINGS.eyeHeight
    p.z = camera.position.z
    // The fly camera consumes the frame: read the action key without taking it.
    const use = inputManager.readAxes().use
    const pressed = use && !useHeld.current
    useHeld.current = use
    outsideRooms(ZERO_MOVE, pressed)
    readPoses()
    atBodyDoor(pressed)
    let reach = nearestInReach(tmp.mounted, p.x, p.z)
    if (reach && Math.abs(p.y - tmp.mounted.find((m) => m.id === reach)!.pose.position.y) > FLY_REACH_HEIGHT) reach = null
    if (reach !== nearby) usePlayerStore.getState().setNearby(reach)
    // E gets in, unless it just worked a door.
    if (pressed && reach && !usePlayerStore.getState().target) takeWheel(reach)
  }

  useFrame((_, delta) => {
    const { mode, nearby, setNearby, aboard } = usePlayerStore.getState()
    const cameraMode = useDebugStore.getState().cameraMode
    const onFoot = mode === 'onFoot'
    const s = state.current
    const body = bodyRef.current
    if (body) {
      body.visible = onFoot && cameraMode === 'map'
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
    if (onFoot && cameraMode === 'fly') {
      if (fov.current.set !== fov.current.base) setFov(0)
      flying(nearby)
      return
    }
    // Frozen while the map camera is on.
    if (!onFoot || cameraMode !== 'player' || !k) {
      // Only walking widens the view.
      if (fov.current.set !== fov.current.base) setFov(0)
      return
    }

    const dt = Math.min(delta, MAX_DT)
    const frame = inputManager.consumeFrame()
    const pressed = frame.use && !useHeld.current
    useHeld.current = frame.use
    if (aboard) {
      cabinStep(aboard, frame, dt, pressed)
      return
    }
    const p = s.position
    const settings = crouchStep(frame, () => isFree(p.x, p.y + STAND_CHECK_LIFT, p.z))
    const desired = walkIntent(s, frame, settings, dt)
    const center = usePlayerStore.getState().crouched ? CROUCH_CENTER_HEIGHT : CENTER_HEIGHT
    k.collider.setTranslation({ x: p.x, y: p.y + center, z: p.z })
    k.controller.computeColliderMovement(k.collider, desired, rapier.QueryFilterFlags.EXCLUDE_SENSORS, WALKER_QUERY_GROUPS)
    applyWalkMove(s, desired, k.controller.computedMovement(), k.controller.computedGrounded(), dt)
    const ground = groundAt(p.x, p.z)
    if (p.y < ground - FALL_RESCUE_DEPTH) {
      p.y = ground + 0.05
      s.velocity.y = 0
    }
    k.collider.setTranslation({ x: p.x, y: p.y + center, z: p.z })
    if (outsideRooms(desired, pressed)) {
      cabinStep(usePlayerStore.getState().aboard!, inputManager.consumeFrame(), 0, false)
      return
    }

    stepBob(s, dt)
    camera.position.set(p.x, p.y + DEFAULT_WALK_SETTINGS.eyeHeight + tmp.offset.y, p.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
    swayCamera()

    readPoses()
    atBodyDoor(pressed)
    const reach = nearestInReach(tmp.mounted, p.x, p.z)
    if (reach !== nearby) setNearby(reach)
    // E gets in, unless it just worked a door.
    if (pressed && reach && !usePlayerStore.getState().target) takeWheel(reach)
  })

  return (
    <group ref={bodyRef} visible={false}>
      <HumanSilhouette position={[0, 0, 0]} />
    </group>
  )
}
