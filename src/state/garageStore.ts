import { create } from 'zustand'
import type { GarageCameraState, GarageFocus } from '@/game/camera/garageCamera'
import type { TrailerFit, VehicleFit } from '@/game/garage'
import type { TrailerId } from '@/game/trailer'
import type { VehicleId } from '@/game/vehicle'

/** closed: playing. open: the window is up, the game paused. closing: its closing animation runs, still paused. */
export type GaragePhase = 'closed' | 'open' | 'closing'
export type GarageTab = 'vehicle' | 'trailer'

/** Length of the window's opening and closing animations, in ms (see `Garage.css`). */
export const GARAGE_ANIMATION_MS = 220

interface GarageState {
  phase: GaragePhase
  /** Vehicle in the garage. */
  vehicle: VehicleId | null
  /** Trailer it came in with: its tab stays for the whole visit, uncoupled or not. */
  trailer: TrailerId | null
  /** The fits as they were on entry: Back restores them, Save keeps the current ones. */
  snapshot: { vehicle: VehicleFit; trailer: TrailerFit | null } | null
  tab: GarageTab
  /** What the camera frames: follows the option unfolded. */
  focus: GarageFocus
  /** Bumped to frame `focus` again (the same section unfolded twice, a tab change). */
  focusToken: number
  /** A lamp option is unfolded: the showroom shows the lamps lit, whatever the vehicle's switch. */
  lit: boolean
}

/**
 * The garage visit. A leaf module: the vehicle keys and the cameras read whether it is open; its
 * actions live in `garageActions`.
 */
export const useGarageStore = create<GarageState>()(() => ({
  phase: 'closed',
  vehicle: null,
  trailer: null,
  snapshot: null,
  tab: 'vehicle',
  focus: 'overview',
  focusToken: 0,
  lit: false,
}))

/** The garage window is up (or closing): the game is paused, the vehicle keys do nothing. */
export const isGarageOpen = (): boolean => useGarageStore.getState().phase !== 'closed'

/**
 * The garage camera's orbit, shared by the showroom (which owns the camera) and the window (which
 * drags and zooms it). Mutated, never rendered from.
 */
export const garageView: {
  camera: GarageCameraState | null
  /** Asks for a frame: the scene renders on demand while the garage is open. */
  invalidate: () => void
} = { camera: null, invalidate: () => {} }
