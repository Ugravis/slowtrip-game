import { useEffect, type RefObject } from 'react'

/** Long enough to outlast the browser's scroll restoration and leva mounting or unfolding its folders. */
const HOLD_FRAMES = 30
/** A click this close to the top of the panel hits its title bar (unfold / fold). */
const TITLE_BAR_PX = 48

/**
 * Keeps the debug panel's scroll container (`.debug-column__panel`) at the top while the page loads, and
 * again after its title bar is clicked: on reload the browser restores the old offset, and as folders
 * mount or unfold the panel would follow them down, hiding its top. Released as soon as the user
 * scrolls.
 */
export const useScrollTopOnLoad = (root: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    let frame = 0
    let id = 0
    let released = false
    const panel = (): HTMLElement | null => root.current?.querySelector<HTMLElement>('.debug-column__panel') ?? null
    const tick = (): void => {
      const el = panel()
      if (el && !released) el.scrollTop = 0
      if (!released && ++frame < HOLD_FRAMES) id = requestAnimationFrame(tick)
    }
    const hold = (): void => {
      cancelAnimationFrame(id)
      released = false
      frame = 0
      id = requestAnimationFrame(tick)
    }
    const release = (): void => {
      released = true
    }
    const onClick = (e: MouseEvent): void => {
      const el = panel()
      if (!el || !(e.target instanceof Node) || !el.contains(e.target)) return
      if (el.scrollTop === 0 && e.clientY - el.getBoundingClientRect().top < TITLE_BAR_PX) hold()
    }
    const events = ['wheel', 'touchstart', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, release, { capture: true, passive: true }))
    window.addEventListener('click', onClick, { capture: true })
    hold()
    return () => {
      cancelAnimationFrame(id)
      events.forEach((e) => window.removeEventListener(e, release, { capture: true }))
      window.removeEventListener('click', onClick, { capture: true })
    }
  }, [root])
}
