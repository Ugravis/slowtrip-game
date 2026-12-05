import type { PointerMode } from '@/game/input'
import { useDebugStore, type CameraMode } from './debugStore'

/**
 * Mouse behavior per view: captured in every player view (Esc frees it for the HUD, and so does opening
 * the winch to pick an anchor), raw in the map view.
 */
export const pointerModeOf = (cameraMode: CameraMode): PointerMode => (cameraMode === 'map' ? 'none' : 'lock')

export const currentPointerMode = (): PointerMode => pointerModeOf(useDebugStore.getState().cameraMode)
