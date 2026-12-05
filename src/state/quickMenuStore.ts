import { create } from 'zustand'
import { inputManager } from '@/game/input'
import { quickActions, type QuickAction } from './quickActions'

interface QuickMenuState {
  open: boolean
  /** The options, read when the menu opens: they stay put while it is shown. */
  actions: QuickAction[]
  /** Option under the cursor: run when the menu closes. */
  hovered: string | null
  /** Option just run by a click, while X is still held: letting go of X does not run it again. */
  clicked: string | null
  /** Hovering another option forgets the click. */
  setHovered: (id: string | null) => void
}

export const useQuickMenuStore = create<QuickMenuState>()((set) => ({
  open: false,
  actions: [],
  hovered: null,
  clicked: null,
  setHovered: (hovered) => set((s) => ({ hovered, clicked: hovered === s.clicked ? s.clicked : null })),
}))

/** X let go sooner than this after pressing it: a slip, nothing runs. */
const MIN_HOLD_MS = 200
let openedAt = 0

export const openQuickMenu = (): void => {
  if (useQuickMenuStore.getState().open) return
  const actions = quickActions()
  if (actions.length === 0) return
  openedAt = performance.now()
  useQuickMenuStore.setState({ open: true, actions, hovered: null, clicked: null })
}

/** A click on an option while X is held: it runs now, the menu stays and shows the new states. */
export const runQuickAction = (id: string): void => {
  const picked = useQuickMenuStore.getState().actions.find((a) => a.id === id)
  if (!picked || picked.disabled) return
  picked.run()
  const actions = quickActions()
  if (actions.length === 0) closeQuickMenu(false)
  else useQuickMenuStore.setState({ actions, hovered: id, clicked: id })
}

/** Reads the options again (a state they show changed meanwhile, like the engine catching). */
export const refreshQuickActions = (): void => {
  if (!useQuickMenuStore.getState().open) return
  const actions = quickActions()
  if (actions.length > 0) useQuickMenuStore.setState({ actions })
}

/** Closes the menu; `run`: the hovered option runs, unless greyed out or just clicked. Nothing hovered cancels. */
export const closeQuickMenu = (run: boolean): void => {
  const { open, actions, hovered, clicked } = useQuickMenuStore.getState()
  if (!open) return
  useQuickMenuStore.setState({ open: false, actions: [], hovered: null, clicked: null })
  const picked = run && hovered !== clicked ? actions.find((a) => a.id === hovered) : undefined
  if (picked && !picked.disabled) picked.run()
}

const offAction = inputManager.onAction((action) => {
  if (action === 'quickMenuOpen') openQuickMenu()
  else if (action === 'quickMenuClose') closeQuickMenu(performance.now() - openedAt >= MIN_HOLD_MS)
})
// A hot update registers a fresh listener: drop this one, or X would open the menu twice.
import.meta.hot?.dispose(offAction)
