import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { attachKeyboardMouse, inputManager } from '@/game/input'
import { useDebugStore } from '@/state/debugStore'

/** Keyboard and pointer-locked mouse for the player and fly views; the map view keeps the raw mouse. */
export const InputBinding = () => {
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(
    () => attachKeyboardMouse(inputManager, canvas, () => useDebugStore.getState().cameraMode !== 'map'),
    [canvas],
  )
  return null
}
