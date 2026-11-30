import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Vec3 } from '@/game/core/math'
import { Euler } from 'three'
import { inputManager } from '@/game/input'
import { createFlyState, updateFly, type FlyState } from '@/game/player'
import { useDebugStore, type CameraMode } from '@/state/debugStore'

/** Start slightly behind and above the spawn, facing it. */
const SPAWN_OFFSET: Vec3 = { x: 0, y: 3, z: 8 }
const SPAWN_PITCH = -0.2
const MAX_DT = 0.1
const euler = new Euler()

const spawnState = (spawn: Vec3): FlyState =>
  createFlyState(
    { x: spawn.x + SPAWN_OFFSET.x, y: spawn.y + SPAWN_OFFSET.y, z: spawn.z + SPAWN_OFFSET.z },
    0,
    SPAWN_PITCH,
  )

export const FlyCamera = ({ spawn }: { spawn: Vec3 }) => {
  const camera = useThree((s) => s.camera)
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const state = useRef<FlyState>(spawnState(spawn))
  const wasActive = useRef(false)
  /** Last non-map view, to know whether fly mode starts from the chase camera. */
  const previousMode = useRef<CameraMode>('player')

  useEffect(() => {
    state.current = spawnState(spawn)
  }, [spawn.x, spawn.y, spawn.z, respawnToken])

  useFrame((_, delta) => {
    const { fly, cameraMode } = useDebugStore.getState()
    const active = cameraMode === 'fly'
    const enteredFromPlayer = active && !wasActive.current && previousMode.current === 'player'
    if (cameraMode !== 'map') previousMode.current = cameraMode
    wasActive.current = active
    // Frozen in the other views; resumes where it left off, or takes over from the chase camera.
    if (!active) return
    if (enteredFromPlayer) {
      euler.setFromQuaternion(camera.quaternion, 'YXZ')
      state.current = createFlyState(camera.position, euler.y, euler.x)
    }
    const frame = inputManager.consumeFrame()
    const s = state.current
    updateFly(s, frame, fly, Math.min(delta, MAX_DT))
    camera.position.set(s.position.x, s.position.y, s.position.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
  })

  return null
}
