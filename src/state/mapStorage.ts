/** world: procedural terrain. testLab: flat greybox with vehicle test obstacles. lab: one configurable test track. */
export type MapId = 'world' | 'testLab' | 'lab'

const MAP_IDS: readonly MapId[] = ['world', 'testLab', 'lab']
const KEY = 'slow-trip:map'

/** Opened on the very first visit, or when the stored map is unknown. */
export const DEFAULT_MAP: MapId = 'testLab'

/** The map open when the page was last left. */
export const loadMap = (): MapId => {
  try {
    const stored = localStorage.getItem(KEY)
    return MAP_IDS.find((id) => id === stored) ?? DEFAULT_MAP
  } catch {
    // Storage unavailable (private mode, sandbox).
    return DEFAULT_MAP
  }
}

export const saveMap = (map: MapId): void => {
  try {
    localStorage.setItem(KEY, map)
  } catch {
    // Not persisted: the choice only lives for this session.
  }
}
