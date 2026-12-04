import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { inputManager } from '@/game/input'
import { createFlyState, updateFly, type FlyState } from '@/game/player'
import { useDebugStore } from '@/state/debugStore'
import { flyStart } from '@/state/playerStore'

const MAX_DT = 0.1

/** Free-fly camera: the walker in flight (see `Walker`), from where the camera was each time the view is taken. */
export const FlyCamera = () => {
  const camera = useThree((s) => s.camera)
  const state = useRef<FlyState>(createFlyState(flyStart.position))
  const wasActive = useRef(false)

  useFrame((_, delta) => {
    const { fly, cameraMode } = useDebugStore.getState()
    const active = cameraMode === 'fly'
    const entered = active && !wasActive.current
    wasActive.current = active
    // The flight is the walker's: it takes off from where the camera was (see `Walker`).
    if (!active) return
    if (entered) state.current = createFlyState(flyStart.position, flyStart.yaw, flyStart.pitch)
    const frame = inputManager.consumeFrame()
    const s = state.current
    updateFly(s, frame, fly, Math.min(delta, MAX_DT))
    camera.position.set(s.position.x, s.position.y, s.position.z)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
  })

  return null
}
