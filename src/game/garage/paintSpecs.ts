import type { VehicleId } from '@/game/vehicle'
import { MOTIFS, PAINT_PIECES, PIECE_SWATCHES, PIECE_ZONES, type Motif, type PaintPiece, type PaintScheme, type PaletteKey } from './paint'
import { THEME_IDS, THEMES, type ThemeId } from './themes'

/** What a drawn vehicle's garage paints: its scheme, motifs, factory theme and swatches. */
export interface PaintSpec {
  /** Each piece's zones on this vehicle. */
  scheme: PaintScheme
  /** The pieces the garage lists (the motif pieces show while their motif is on). */
  pieces: readonly PaintPiece[]
  /** The motifs the model is cut for. */
  motifs: readonly Motif[]
  factory: ThemeId
  swatches: Record<PaintPiece, readonly string[]>
}

/** What a vehicle changes from the defaults. */
interface PaintSpecDiff {
  /** Pieces whose zones differ from `PIECE_ZONES`. */
  scheme?: Partial<Record<PaintPiece, readonly PaletteKey[]>>
  /** Pieces the vehicle hasn't (no zone on its model and kit). Default: none. */
  without?: readonly PaintPiece[]
  motifs?: readonly Motif[]
  factory?: ThemeId
  /** Swatches replacing a piece's `PIECE_SWATCHES`. */
  swatches?: Partial<Record<PaintPiece, readonly string[]>>
}

/** Per drawn vehicle. A test checks each against its model: every painted zone in a listed piece, every motif's zones on it. */
const DIFFS: Partial<Record<VehicleId, PaintSpecDiff>> = {
  pickup: { motifs: ['upperContrast', 'twoTone'], factory: 'factory' },
}

const MOTIF_PIECES = new Set(Object.values(MOTIFS).map((m) => m.piece))

const specOf = (id: VehicleId): PaintSpec => {
  const d = DIFFS[id] ?? {}
  return {
    scheme: { ...PIECE_ZONES, ...d.scheme },
    pieces: PAINT_PIECES.filter((p) => !d.without?.includes(p) && !MOTIF_PIECES.has(p)),
    // A test vehicle lists them all (greyed out): its garage shows every option.
    motifs: d.motifs ?? (DIFFS[id] ? [] : (Object.keys(MOTIFS) as Motif[])),
    factory: d.factory ?? 'factory',
    swatches: { ...PIECE_SWATCHES, ...d.swatches },
  }
}

const cache = new Map<VehicleId, PaintSpec>()
export const paintSpecOf = (id: VehicleId): PaintSpec => {
  let s = cache.get(id)
  if (!s) cache.set(id, (s = specOf(id)))
  return s
}

/** The vehicles with their own paint spec (drawn ones). */
export const PAINTED_IDS = Object.keys(DIFFS) as VehicleId[]

/** The themes a vehicle can wear: those offered to it (`only`) whose motifs it has. */
export const themesOf = (id: VehicleId): readonly ThemeId[] => {
  const { motifs } = paintSpecOf(id)
  return THEME_IDS.filter((t) => (THEMES[t].only?.includes(id) ?? true) && THEMES[t].motifs.every((m) => motifs.includes(m)))
}

/** The pieces the garage lists now: the vehicle's, and a motif's own while it is on. */
export const shownPieces = (id: VehicleId, motifs: readonly Motif[]): readonly PaintPiece[] => {
  const spec = paintSpecOf(id)
  const on = new Set(motifs.filter((m) => spec.motifs.includes(m)).map((m) => MOTIFS[m].piece))
  return PAINT_PIECES.filter((p) => spec.pieces.includes(p) || on.has(p))
}
