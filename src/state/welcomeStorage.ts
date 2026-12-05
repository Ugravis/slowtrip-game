const KEY = 'slow-trip:hide-welcome'
const TIP_KEY = 'slow-trip:hide-aim-tip'

const load = (key: string): boolean => {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

const save = (key: string, hide: boolean): void => {
  try {
    if (hide) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // Not persisted: the popup shows again on the next load.
  }
}

/** The player asked not to see the welcome popup again. */
export const loadHideWelcome = (): boolean => load(KEY)
export const saveHideWelcome = (hide: boolean): void => save(KEY, hide)

/** The player asked not to see the aim mode tip (after the welcome popup) again. */
export const loadHideAimTip = (): boolean => load(TIP_KEY)
export const saveHideAimTip = (hide: boolean): void => save(TIP_KEY, hide)
