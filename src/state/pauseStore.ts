import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { useCargoStore } from './cargoStore'
import { useGarageStore } from './garageStore'
import { useQuickMenuStore } from './quickMenuStore'

interface PauseState {
  /** The pause menu is up: the game is frozen, the keys do nothing. */
  open: boolean
  /** Bumped by a restart: the actors (vehicles, trailers, walker, cameras) are built anew. */
  run: number
}

export const usePauseStore = create<PauseState>()(() => ({ open: false, run: 0 }))

/** Freezes the game under the pause menu and frees the mouse. */
export const openPause = (): void => {
  if (usePauseStore.getState().open) return
  inputManager.lockBlocked = true
  inputManager.suspended = true
  if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
  usePauseStore.setState({ open: true })
}

/** Back to the game; `lock` takes the mouse again (needs a user gesture: a click on Resume). */
export const closePause = (lock: boolean): void => {
  if (!usePauseStore.getState().open) return
  inputManager.lockBlocked = false
  inputManager.suspended = false
  usePauseStore.setState({ open: false })
  if (lock) inputManager.lockPointer?.()
}

/**
 * Whether Escape may open the pause menu. It never outranks Escape's other uses: read before they act
 * (capture phase), it gives way while the mouse is captured or still being retried (Escape leaves aim
 * mode), during a drag-to-look, and while a window or a dialog is up (garage, cargo, quick menu, welcome).
 */
export const escapeMayPause = (): boolean =>
  !document.pointerLockElement &&
  !inputManager.softLocked &&
  !inputManager.dragLooking &&
  !inputManager.lockBlocked &&
  !inputManager.suspended &&
  useGarageStore.getState().phase === 'closed' &&
  useCargoStore.getState().zone === null &&
  !useQuickMenuStore.getState().open
