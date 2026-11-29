import { useEffect, useState } from 'react'

const QUERY = '(pointer: coarse)'
/** `?touch` in the URL forces touch controls on desktop, for testing. */
const FORCED = new URLSearchParams(window.location.search).has('touch')

export const useIsTouchDevice = (): boolean => {
  const [isTouch, setIsTouch] = useState(
    () => FORCED || window.matchMedia(QUERY).matches || navigator.maxTouchPoints > 0,
  )
  useEffect(() => {
    const mql = window.matchMedia(QUERY)
    const onChange = (e: MediaQueryListEvent): void => setIsTouch(e.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])
  return isTouch
}
