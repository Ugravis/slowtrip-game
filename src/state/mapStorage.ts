/** world: procedural terrain. testLab: flat greybox with vehicle test obstacles. */
export type MapId = 'world' | 'testLab'

/** Every load opens the test lab; the debug panel switches maps for the session only. */
export const DEFAULT_MAP: MapId = 'testLab'
