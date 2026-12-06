import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ComponentType, type ReactNode } from 'react'
import { Euler, MeshBasicMaterial, MeshStandardMaterial, SpotLight, Vector3, type Group } from 'three'
import { createHeldSway, updateHeldSway } from '@/game/player'
import { useDebugStore } from '@/state/debugStore'
import { useGarageStore } from '@/state/garageStore'
import { usePlayerStore, walkerMotion, type HeldItem as HeldItemId } from '@/state/playerStore'

/** Where the hand holds an item, in camera space (-z ahead): low on the right, at arm's length. */
const HAND = { x: 0.17, y: -0.15, z: -0.34 }

/** Hand lamp: body and head along -z, lens at the front. */
const LAMP = {
  bodyRadius: 0.016,
  bodyLength: 0.15,
  headRadius: 0.027,
  headLength: 0.05,
  lensDepth: 0.004,
}
/**
 * Beam: intensity, cone half angle, soft edge, reach. Narrow, and fading with distance (decay 1) rather than its
 * square: with a wide cone or decay 2, the nearest surface in the cone (the ground below the aim) outshines the aim.
 */
const BEAM = { intensity: 12, angle: 0.34, penumbra: 0.85, distance: 45, decay: 1, color: '#fff2dc' }

const HandLamp = () => {
  const materials = useMemo(
    () => ({
      body: new MeshStandardMaterial({ color: '#34383d', metalness: 0.25, roughness: 0.5 }),
      head: new MeshStandardMaterial({ color: '#a3a8ae', metalness: 0.25, roughness: 0.4 }),
      grip: new MeshStandardMaterial({ color: '#8d9298', roughness: 0.8 }),
      lens: new MeshBasicMaterial({ color: BEAM.color }),
    }),
    [],
  )
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])
  // Built here with its target as a child: aimed down the camera's -z whatever the frame updates first.
  const beam = useMemo(() => {
    const light = new SpotLight(BEAM.color, BEAM.intensity, BEAM.distance, BEAM.angle, BEAM.penumbra, BEAM.decay)
    // A spot light starts one meter up (`Object3D.DEFAULT_UP`): back to the eye.
    light.position.set(0, 0, 0)
    light.target.position.set(0, 0, -1)
    light.add(light.target)
    return light
  }, [])
  useEffect(() => () => beam.dispose(), [beam])
  const front = -(LAMP.bodyLength / 2 + LAMP.headLength)

  return (
    <>
      <Hand>
        {/* Cylinders stand along y: laid along z. */}
        <group rotation-x={Math.PI / 2}>
          <mesh material={materials.body}>
            <cylinderGeometry args={[LAMP.bodyRadius, LAMP.bodyRadius, LAMP.bodyLength, 16]} />
          </mesh>
          <mesh material={materials.grip} position-y={0.02}>
            <cylinderGeometry args={[LAMP.bodyRadius * 1.08, LAMP.bodyRadius * 1.08, LAMP.bodyLength * 0.45, 16]} />
          </mesh>
          {/* Head flares toward the lens (cylinder bottom is -z once laid). */}
          <mesh material={materials.head} position-y={-(LAMP.bodyLength + LAMP.headLength) / 2}>
            <cylinderGeometry args={[LAMP.bodyRadius, LAMP.headRadius, LAMP.headLength, 20]} />
          </mesh>
          <mesh material={materials.lens} position-y={front - LAMP.lensDepth / 2}>
            <cylinderGeometry args={[LAMP.headRadius * 0.85, LAMP.headRadius * 0.85, LAMP.lensDepth, 20]} />
          </mesh>
        </group>
      </Hand>
      {/* Cast from the eye along the view, not from the lens: centered on the crosshair at any distance, a wall
        up close included. The lamp itself lies outside the cone. */}
      <primitive object={beam} />
    </>
  )
}

const MAX_DT = 0.1
/** Past this ground speed, the camera jumped (a take-off, a teleport): no swing from it. */
const MAX_SPEED = 15
const look = new Euler(0, 0, 0, 'YXZ')
const step = new Vector3()

/** Wraps an angle difference into [-π, π]. */
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))

/** The hand: holds its item where `HAND` sets it, swinging with the steps on foot and trailing the look. */
const Hand = ({ children }: { children: ReactNode }) => {
  const group = useRef<Group>(null)
  const sway = useRef(createHeldSway())
  /** Camera of the previous frame; `seen` false until the first one. */
  const last = useRef({ seen: false, x: 0, z: 0, yaw: 0, pitch: 0 })

  useFrame(({ camera }, delta) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(delta, MAX_DT)
    look.setFromQuaternion(camera.quaternion, 'YXZ')
    const prev = last.current
    const walking = usePlayerStore.getState().mode === 'onFoot' && useDebugStore.getState().cameraMode === 'player'
    let speed = 0
    let yawRate = 0
    let pitchRate = 0
    if (prev.seen && dt > 0) {
      speed = step.set(camera.position.x - prev.x, 0, camera.position.z - prev.z).length() / dt
      // No swing in the air: a jump, a fall.
      if (!walking || !walkerMotion.grounded || speed > MAX_SPEED) speed = 0
      yawRate = wrap(look.y - prev.yaw) / dt
      pitchRate = (look.x - prev.pitch) / dt
    }
    Object.assign(prev, { seen: true, x: camera.position.x, z: camera.position.z, yaw: look.y, pitch: look.x })
    const s = sway.current
    updateHeldSway(s, dt, speed, yawRate, pitchRate)
    g.position.set(HAND.x + s.x, HAND.y + s.y, HAND.z)
    g.rotation.set(s.pitch, s.yaw, 0)
  })

  return (
    <group ref={group} position={[HAND.x, HAND.y, HAND.z]}>
      {children}
    </group>
  )
}

const ITEMS: Record<HeldItemId, ComponentType> = { lamp: HandLamp }

/**
 * The item in hand, held in front of the camera on foot or flying (see `isAfoot`): no body, only the item.
 * Portalled into the camera, which joins the scene for it, so the item follows it with no frame of lag.
 * Its light, mounted only while held: the first time, materials compile for one more spot light.
 */
export const HeldItem = () => {
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const held = usePlayerStore((s) => s.held)
  const onFoot = usePlayerStore((s) => s.mode === 'onFoot')
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const garage = useGarageStore((s) => s.phase !== 'closed')
  const shown = held !== null && !garage && (cameraMode === 'fly' || (cameraMode === 'player' && onFoot))

  // A camera renders its children only from inside the scene.
  useEffect(() => {
    if (!shown || camera.parent) return
    scene.add(camera)
    return () => void scene.remove(camera)
  }, [shown, camera, scene])

  if (!shown) return null
  const Item = ITEMS[held]
  return createPortal(<Item />, camera)
}
