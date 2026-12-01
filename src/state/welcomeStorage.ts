const KEY = 'slow-trip:hide-welcome'

/** The player asked not to see the welcome popup again. */
export const loadHideWelcome = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export const saveHideWelcome = (hide: boolean): void => {
  try {
    if (hide) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Not persisted: the popup shows again on the next load.
  }
}
