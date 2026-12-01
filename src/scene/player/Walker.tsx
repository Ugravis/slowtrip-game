import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { Quaternion, Vector3, type Group } from 'three'
import { inputManager } from '@/game/input'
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
import { usePlayerStore } from '@/state/playerStore'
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

const BOUNDS = Object.fromEntries(VEHICLE_IDS.map((id) => [id, bodyBounds(VEHICLES[id].spec)])) as Record<VehicleId, Bounds>

interface Props {
  chassisRefs: Record<VehicleId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * First-person walker: a capsule moved by Rapier's character controller (slopes,
 * steps, vehicles and lab blocks block it). E gets in the nearest vehicle within
 * reach, or out of the driven one. Seen as a mannequin from the fly and map views.
 */
export const Walker = ({ chassisRefs, groundAt }: Props) => {
  const camera = useThree((s) => s.camera)
  const { world, rapier } = useRapier()
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const state = useRef(createWalkState({ x: 0, y: 0, z: 0 }))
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

  useEffect(
    () =>
      inputManager.onAction((action) => {
        if (action !== 'interact' || useDebugStore.getState().cameraMode !== 'player') return
        if (usePlayerStore.getState().mode === 'driving') getOut()
        else getIn()
      }),
    // The handlers only read refs and stores.
    [],
  )

  useFrame((_, delta) => {
    const { mode, nearby, setNearby } = usePlayerStore.getState()
    const cameraMode = useDebugStore.getState().cameraMode
    const onFoot = mode === 'onFoot'
    const s = state.current
    const body = bodyRef.current
    if (body) {
      body.visible = onFoot && cameraMode !== 'player'
      body.position.set(s.position.x, s.position.y, s.position.z)
      body.rotation.y = s.yaw
    }
    const k = kcc.current
    // Frozen while the fly or map camera is on.
    if (!onFoot || cameraMode !== 'player' || !k) return

    const dt = Math.min(delta, MAX_DT)
    const frame = inputManager.consumeFrame()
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
