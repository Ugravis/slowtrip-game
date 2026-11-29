import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Vec3 } from '@/game/core/math'
import { attachKeyboardMouse, inputManager } from '@/game/input'
import { createFlyState, updateFly, type FlyState } from '@/game/player'
import { useDebugStore } from '@/state/debugStore'

/** Start slightly behind and above the spawn, facing it. */
const SPAWN_OFFSET: Vec3 = { x: 0, y: 3, z: 8 }
const SPAWN_PITCH = -0.2
const MAX_DT = 0.1

const spawnState = (spawn: Vec3): FlyState =>
  createFlyState(
    { x: spawn.x + SPAWN_OFFSET.x, y: spawn.y + SPAWN_OFFSET.y, z: spawn.z + SPAWN_OFFSET.z },
    0,
    SPAWN_PITCH,
  )

export const FlyCamera = ({ spawn }: { spawn: Vec3 }) => {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const respawnToken = useDebugStore((s) => s.respawnToken)
  const state = useRef<FlyState>(spawnState(spawn))

  useEffect(
    () => attachKeyboardMouse(inputManager, canvas, () => useDebugStore.getState().cameraMode === 'player'),
    [canvas],
  )

  useEffect(() => {
    state.current = spawnState(spawn)
  }, [spawn.x, spawn.y, spawn.z, respawnToken])

  useFrame((_, delta) => {
    const frame = inputManager.consumeFrame()
    const { fly, cameraMode } = useDebugStore.getState()
    // Frozen while the map view owns the screen; resumes where it left off.
    if (cameraMode !== 'player') return
    const s = state.current
    updateFly(s, frame, fly, Math.min(delta, MAX_DT))
    camera.position.set(s.position.x, s.position.y, s.position.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
  })

  return null
}
