import { PALETTE, PALETTE_CELLS, type PaletteKey } from './paint'

/** How far (in cells) a u may sit from its cell's center: the export puts it right there, give or take float error. */
const CENTER_TOLERANCE = 0.01

/** The palette key on each cell, or undefined for a free cell. */
export const KEY_OF_CELL: readonly (PaletteKey | undefined)[] = (() => {
  const keys: (PaletteKey | undefined)[] = Array.from({ length: PALETTE_CELLS }, () => undefined)
  for (const [key, cell] of Object.entries(PALETTE) as [PaletteKey, (typeof PALETTE)[PaletteKey]][]) keys[cell.cell] = key
  return keys
})()

/** The palette's layout as the Blender export stamps it into a `.glb` (`asset.extras.palette`). */
export interface PaletteStamp {
  cells: number
  keys: Record<string, number>
}

export const PALETTE_STAMP: PaletteStamp = {
  cells: PALETTE_CELLS,
  keys: Object.fromEntries((Object.keys(PALETTE) as PaletteKey[]).sort().map((k) => [k, PALETTE[k].cell])),
}

/** Why a model's stamp doesn't match palette.json, or null when it does: the model must be re-exported. */
export const stampMismatch = (stamp: PaletteStamp | undefined): string | null => {
  if (!stamp) return 'no palette stamp: exported before the stamp, re-export it'
  if (stamp.cells !== PALETTE_STAMP.cells) return `${stamp.cells} cells, palette.json has ${PALETTE_STAMP.cells}`
  const keys = new Set([...Object.keys(stamp.keys), ...Object.keys(PALETTE_STAMP.keys)])
  for (const k of keys) {
    if (stamp.keys[k] !== PALETTE_STAMP.keys[k]) return `key ${k}: cell ${stamp.keys[k] ?? 'none'} in the model, ${PALETTE_STAMP.keys[k] ?? 'none'} in palette.json`
  }
  return null
}

/** What a mesh's UVs read: the vertices on each key, and the strays (off a cell's center, outside the texture or on a free cell). */
export interface PaletteUse {
  keys: Map<PaletteKey, number>
  stray: number
}

/** Reads a mesh's palette UVs (u, v pairs, or every `stride` values): which keys it uses. */
export const paletteUse = (uv: ArrayLike<number>, stride = 2): PaletteUse => {
  const keys = new Map<PaletteKey, number>()
  let stray = 0
  for (let i = 0; i < uv.length; i += stride) {
    const at = uv[i]! * PALETTE_CELLS
    const cell = Math.floor(at)
    const key = KEY_OF_CELL[cell]
    if (cell < 0 || cell >= PALETTE_CELLS || Math.abs(at - cell - 0.5) > CENTER_TOLERANCE || !key) stray++
    else keys.set(key, (keys.get(key) ?? 0) + 1)
  }
  return { keys, stray }
}
