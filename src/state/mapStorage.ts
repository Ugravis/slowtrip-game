const KEY = 'slow-trip:map'

/** world: procedural terrain. testLab: flat greybox with vehicle test obstacles. */
export type MapId = 'world' | 'testLab'

/** Map kept across reloads, so tuning sessions in the test lab survive a refresh. */
export const loadMap = (): MapId => {
  try {
    return localStorage.getItem(KEY) === 'testLab' ? 'testLab' : 'world'
  } catch {
    return 'world'
  }
}

export const saveMap = (map: MapId): void => {
  try {
    localStorage.setItem(KEY, map)
  } catch {
    // Not persisted: the choice only lives for this session.
  }
}
