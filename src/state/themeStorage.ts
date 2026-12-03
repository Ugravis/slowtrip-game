import { create } from 'zustand'

/** Color theme of the site's pages besides the game (the blueprints): the game keeps its own look. */
export type Theme = 'dark' | 'light'
export const THEMES: readonly Theme[] = ['dark', 'light']

const KEY = 'slow-trip:theme'

const loadTheme = (): Theme => {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** Sets `data-theme` on the root element and remembers the choice. */
const applyTheme = (theme: Theme): void => {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // Not persisted: the choice only lives for this session.
  }
}

/** Shared by every page but the game's; dark by default, kept across reloads. Applied on import, before the first render. */
export const useThemeStore = create<{ theme: Theme; setTheme: (theme: Theme) => void }>()((set) => ({
  theme: loadTheme(),
  setTheme: (theme) => set({ theme }),
}))

applyTheme(useThemeStore.getState().theme)
useThemeStore.subscribe((s, prev) => {
  if (s.theme !== prev.theme) applyTheme(s.theme)
})
