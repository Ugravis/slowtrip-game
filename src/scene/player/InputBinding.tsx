import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { attachKeyboardMouse, inputManager } from '@/game/input'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { currentPointerMode } from '@/state/pointerMode'
import { useTowBarStore } from '@/state/towBarStore'
import { useWinchStore } from '@/state/winchStore'

const isFinePointer = (): boolean => window.matchMedia('(pointer: fine)').matches

/**
 * Keyboard and mouse: pointer-locked look in every player view (Esc frees the cursor for the HUD, a drag
 * on the scene still looks around, a click takes the mouse back), raw mouse in map view. Opening the
 * winch, or picking a tow bar's eye, frees the cursor to point at an anchor (a click on one picks it, elsewhere takes the mouse back:
 * the center dot aims then); closing it takes the mouse back. Changing views takes or frees the mouse
 * right away, and so does stepping out on foot: the key press or click behind it is the user gesture
 * the lock needs.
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
      if (mode === 'lock' && isFinePointer()) inputManager.lockPointer?.()
      else if (mode !== 'lock' && document.pointerLockElement === canvas) document.exitPointerLock()
    }
    // On foot (out of the seat, or taking off), the mouse is always the walker's eyes.
    const onFoot = usePlayerStore.subscribe((s, prev) => {
      if (s.mode === 'onFoot' && prev.mode !== 'onFoot' && isFinePointer()) inputManager.lockPointer?.()
    })
    const offDebug = useDebugStore.subscribe(sync)
    const offWinch = useWinchStore.subscribe((s, prev) => {
      if (s.selecting === prev.selecting || currentPointerMode() !== 'lock') return
      if (!s.selecting && isFinePointer()) inputManager.lockPointer?.()
      else if (s.selecting && document.pointerLockElement === canvas) document.exitPointerLock()
    })
    const offBar = useTowBarStore.subscribe((s, prev) => {
      if (s.picking === prev.picking || currentPointerMode() !== 'lock') return
      if (!s.picking && isFinePointer()) inputManager.lockPointer?.()
      else if (s.picking && document.pointerLockElement === canvas) document.exitPointerLock()
    })
    return () => {
      offDebug()
      offWinch()
      offBar()
      onFoot()
    }
  }, [canvas])
  return null
}
