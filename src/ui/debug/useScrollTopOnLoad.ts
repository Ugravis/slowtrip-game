import { useEffect, type RefObject } from 'react'

/** Long enough to outlast the browser's scroll restoration and leva mounting its folders. */
const HOLD_FRAMES = 30

/**
 * Keeps the panel's scroll container at the top while the page loads. On reload the
 * browser restores the old offset, then scroll anchoring follows folders as they
 * mount, and the panel opens at the bottom. Released as soon as the user scrolls.
 */
export const useScrollTopOnLoad = (root: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    let frame = 0
    let id = 0
    let released = false
    const release = () => {
      released = true
    }
    const tick = () => {
      const el = [...(root.current?.querySelectorAll<HTMLElement>('*') ?? [])].find(
        (e) => getComputedStyle(e).overflowY === 'auto',
      )
      if (el && !released) {
        el.style.overflowAnchor = 'none'
        el.scrollTop = 0
      }
      if (!released && ++frame < HOLD_FRAMES) id = requestAnimationFrame(tick)
    }
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, release, { once: true, capture: true }))
    id = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(id)
      events.forEach((e) => window.removeEventListener(e, release, { capture: true }))
    }
  }, [root])
}
