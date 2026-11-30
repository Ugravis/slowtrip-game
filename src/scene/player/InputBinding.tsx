import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { attachKeyboardMouse, inputManager } from '@/game/input'
import { useDebugStore } from '@/state/debugStore'
import { currentPointerMode, usePlayerStore } from '@/state/playerStore'

const isFinePointer = (): boolean => window.matchMedia('(pointer: fine)').matches

/**
 * Keyboard and mouse: pointer-locked look on foot and in fly view, free cursor with
 * drag-to-look while driving, raw mouse in map view. Switching views (E, F) takes or
 * releases the pointer right away: the key press is the user gesture the lock needs.
 */
export const InputBinding = () => {
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => attachKeyboardMouse(inputManager, canvas, currentPointerMode), [canvas])

  useEffect(() => {
    let previous = currentPointerMode()
    const sync = (): void => {
      const mode = currentPointerMode()
      if (mode === previous) return
      previous = mode
      const locked = document.pointerLockElement === canvas
      if (mode === 'lock' && !locked && isFinePointer()) {
        Promise.resolve(canvas.requestPointerLock()).catch(() => undefined)
      } else if (mode !== 'lock' && locked) {
        document.exitPointerLock()
      }
    }
    const unsubDebug = useDebugStore.subscribe(sync)
    const unsubPlayer = usePlayerStore.subscribe(sync)
    return () => {
      unsubDebug()
      unsubPlayer()
    }
  }, [canvas])
  return null
}
