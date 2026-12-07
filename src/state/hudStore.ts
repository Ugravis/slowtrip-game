import { create } from 'zustand'

const KEY = 'slow-trip:hud-extended'

const load = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Head-up display in the cockpit view: the main panel alone, or extended with its side panels. Kept across reloads. */
export const useHudStore = create<{ extended: boolean; toggleExtended: () => void }>()((set) => ({
  extended: load(),
  toggleExtended: () => set((s) => ({ extended: !s.extended })),
}))

useHudStore.subscribe((s, prev) => {
  if (s.extended === prev.extended) return
  try {
    localStorage.setItem(KEY, s.extended ? '1' : '0')
  } catch {
    // Not persisted: the choice only lives for this session.
  }
})
