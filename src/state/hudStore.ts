import { create } from 'zustand'

const KEY = 'slow-trip:hud-extended'

const load = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

interface HudState {
  extended: boolean
  toggleExtended: () => void
  /** The garage's preview: its own choice, folded on each visit, the game's left alone. Not kept. */
  previewExtended: boolean
  togglePreviewExtended: () => void
}

/** Head-up display in the cockpit view: the main panel alone, or extended with its side panels. Kept across reloads. */
export const useHudStore = create<HudState>()((set) => ({
  extended: load(),
  toggleExtended: () => set((s) => ({ extended: !s.extended })),
  previewExtended: false,
  togglePreviewExtended: () => set((s) => ({ previewExtended: !s.previewExtended })),
}))

/** Whether the display, the game's or the garage's preview, is extended. */
export const hudExtended = (s: HudState, preview: boolean): boolean => (preview ? s.previewExtended : s.extended)
/** Extends or folds the display, the game's or the garage's preview. */
export const toggleHudExtended = (preview: boolean): void => {
  const s = useHudStore.getState()
  if (preview) s.togglePreviewExtended()
  else s.toggleExtended()
}

useHudStore.subscribe((s, prev) => {
  if (s.extended === prev.extended) return
  try {
    localStorage.setItem(KEY, s.extended ? '1' : '0')
  } catch {
    // Not persisted: the choice only lives for this session.
  }
})
