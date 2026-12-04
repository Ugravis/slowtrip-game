import { useSyncExternalStore } from 'react'
import { inputManager, SOFT_LOCK_EVENT } from '@/game/input'

const subscribe = (onChange: () => void): (() => void) => {
  document.addEventListener('pointerlockchange', onChange)
  document.addEventListener(SOFT_LOCK_EVENT, onChange)
  return () => {
    document.removeEventListener('pointerlockchange', onChange)
    document.removeEventListener(SOFT_LOCK_EVENT, onChange)
  }
}
// Soft lock too: the mouse already turns the camera while the browser holds the real lock back. Not the
// lock a drag-to-look holds while it lasts.
const locked = (): boolean =>
  (document.pointerLockElement !== null && !inputManager.dragLooking) || inputManager.softLocked

/** Whether the mouse is captured by the scene (renders only when that changes). */
export const usePointerLocked = (): boolean => useSyncExternalStore(subscribe, locked, () => false)
