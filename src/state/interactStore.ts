import { create } from 'zustand'
import { InteractionSystem } from '@/game/interact'

/**
 * The map's interactive zones. Kept across hot updates: zones registered by the scene
 * would otherwise live in a stale instance.
 */
export const interactionSystem: InteractionSystem = import.meta.hot?.data.interaction ?? new InteractionSystem()
if (import.meta.hot) import.meta.hot.data.interaction = interactionSystem

interface InteractState {
  /** Message suffix of the zone in reach (`interact.<prompt>`), null when none. */
  prompt: string | null
  /** Holding the action key does something. */
  usable: boolean
}

/** What the HUD shows of the zone in reach; written only when it changes. */
export const useInteractStore = create<InteractState>()(() => ({ prompt: null, usable: false }))

/** Mirrors the system's offer into the store, from the physics step: a no-op unless it changed. */
export const publishOffer = (): void => {
  const offer = interactionSystem.offer
  const prompt = offer?.prompt ?? null
  const usable = offer?.usable ?? false
  const s = useInteractStore.getState()
  if (s.prompt !== prompt || s.usable !== usable) useInteractStore.setState({ prompt, usable })
}
