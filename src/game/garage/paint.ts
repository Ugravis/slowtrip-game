import PALETTE_JSON from '@/game/vehicle/palette.json'

/**
 * Three layers, from the model to the garage:
 * - zone: a palette key, one cell of the palette row. Each face of a model (Blender) reads one zone. Zones are never
 *   merged: they are what the asset allows. `palette.json` is their one source (the Blender scripts read it too):
 *   cell, preview color, and the surface of a zone the garage doesn't paint.
 * - piece: what the player paints, a color and a finish over one or more zones (`PIECE_ZONES`, per vehicle in
 *   `paintSpecs.ts`). A painted zone always takes its piece's color: the factory look is a theme (`themes.ts`).
 * - motif: an option moving some zones from their piece to another (`MOTIFS`): two-tone band, contrasting top.
 */
export type PaletteKey = keyof typeof PALETTE_JSON.keys
export interface PaletteCell {
  cell: number
  color: string
  roughness: number
  metalness: number
}
export const PALETTE_CELLS: number = PALETTE_JSON.cells
export const PALETTE: Record<PaletteKey, PaletteCell> = PALETTE_JSON.keys

/** The pieces the garage paints, in the order it lists them. `upper` and `accent` only while their motif is on. */
export type PaintPiece = 'body' | 'upper' | 'accent' | 'cladding' | 'bumpers' | 'rims' | 'interior' | 'seats' | 'protection' | 'frame' | 'hooks'
export const PAINT_PIECES: readonly PaintPiece[] = ['body', 'upper', 'accent', 'cladding', 'bumpers', 'rims', 'interior', 'seats', 'protection', 'frame', 'hooks']

/** Where the garage lists a piece: its exterior paint option or its interior one. */
export type PaintSide = 'outside' | 'inside'
export const PIECE_SIDE: Record<PaintPiece, PaintSide> = {
  body: 'outside',
  upper: 'outside',
  accent: 'outside',
  cladding: 'outside',
  bumpers: 'outside',
  rims: 'outside',
  interior: 'inside',
  seats: 'inside',
  protection: 'outside',
  frame: 'outside',
  hooks: 'outside',
}

/** Default scheme: each piece's zones. A zone in no piece keeps its `palette.json` color and surface (fixed). */
export const PIECE_ZONES: Record<PaintPiece, readonly PaletteKey[]> = {
  // The motif zones ride with the body until a motif takes them; the tow point mounts too.
  body: ['paint', 'upper', 'accent1', 'accent2', 'accent3', 'accent4', 'towMount'],
  upper: [],
  accent: [],
  cladding: ['cladding'],
  bumpers: ['bumper', 'grilleFrame'],
  rims: ['rim'],
  interior: ['interior', 'dash', 'carpet'],
  seats: ['seat'],
  protection: ['liner', 'step'],
  frame: ['steel'],
  hooks: ['shackle'],
}

/** Optional motifs: on, their zones leave their piece for the motif's own. */
export type Motif = 'upperContrast' | 'twoTone'
export const MOTIFS: Record<Motif, { piece: PaintPiece; zones: readonly PaletteKey[] }> = {
  /** Everything above the belt line but the trim: roof, pillars. */
  upperContrast: { piece: 'upper', zones: ['upper'] },
  /** A band all round the sides, between the belt line and the sills. */
  twoTone: { piece: 'accent', zones: ['accent1'] },
}
export const MOTIF_IDS = Object.keys(MOTIFS) as Motif[]

/**
 * Surface finishes. The paint reflects a sky gradient (`paintReflection`, no environment map): metal reads from
 * every angle. Metalness stays below 1 but on chrome, so a metallic paint keeps some of its own color.
 */
export type Finish = 'matte' | 'satin' | 'gloss' | 'metallic' | 'chrome'
export const FINISHES: readonly Finish[] = ['matte', 'satin', 'gloss', 'metallic', 'chrome']
export const FINISH_SURFACE: Record<Finish, { roughness: number; metalness: number }> = {
  matte: { roughness: 0.85, metalness: 0 },
  satin: { roughness: 0.55, metalness: 0 },
  gloss: { roughness: 0.3, metalness: 0 },
  metallic: { roughness: 0.3, metalness: 0.5 },
  chrome: { roughness: 0.12, metalness: 0.9 },
}

/** A piece's color: its own (`#rrggbb`), or the body's (`BODY_COLOR`). */
export const BODY_COLOR = 'body'
export interface PiecePaint {
  color: string
  finish: Finish
}
export type VehiclePaint = Record<PaintPiece, PiecePaint>

/** The color a piece shows: its own, or the body's. */
export const colorOf = (paint: VehiclePaint, piece: PaintPiece): string => {
  const c = paint[piece].color
  return c === BODY_COLOR ? paint.body.color : c
}

/**
 * The swatches the garage offers per piece: plausible colors for that part. Any other color comes from the free
 * picker. A vehicle may offer others (`PaintSpec.swatches`).
 */
export const PIECE_SWATCHES: Record<PaintPiece, readonly string[]> = {
  body: ['#f2f1ec', '#b9bec5', '#5d636b', '#1d1e21', '#a8432e', '#a3262a', '#6b1f2a', '#d0641f', '#e3b43a', '#2f4a32', '#5d6340', '#1f2f4a', '#2f5d8a', '#c9b48a', '#6b4a32'],
  upper: ['#f2f1ec', '#b9bec5', '#5d636b', '#1d1e21', '#c9b48a', '#a3262a', '#2f4a32', '#1f2f4a'],
  accent: ['#f2f1ec', '#e9e2cf', '#b9bec5', '#5d636b', '#1d1e21', '#c9b48a', '#a3262a', '#1f2f4a'],
  cladding: ['#1b1c1f', '#3a3d42', '#5d636b', '#8f8466'],
  bumpers: ['#c8cdd3', '#b9bec5', '#5d636b', '#3a3d42', '#1b1c1f', '#f2f1ec'],
  rims: ['#b9bec5', '#8e939a', '#3a3d42', '#1d1e21', '#8a6a3a', '#f2f1ec'],
  interior: ['#1b1c1f', '#2e2f33', '#4a4a4f', '#b8a88a', '#5a4030', '#6b1f22'],
  seats: ['#1b1c1f', '#4a4a4f', '#b8a88a', '#8a5a36', '#5a4030', '#7a1f24'],
  protection: ['#2b2b2d', '#3a3d42', '#6a6d70', '#5d5a40', '#8f8466'],
  frame: ['#1d1e21', '#5d636b', '#8e939a', '#8c2a24', '#2f4a32'],
  hooks: ['#c0212b', '#e3b43a', '#e0701c', '#2f5d8a', '#1d1e21', '#b9bec5'],
}

/** The window glass: its tint and how much of the light it stops. */
export interface GlassTint {
  color: string
  opacity: number
}
export const FACTORY_GLASS: GlassTint = { color: '#3f5059', opacity: 0.35 }
export const GLASS_PALETTE: readonly string[] = [FACTORY_GLASS.color, '#3a3a3c', '#2f4a3a', '#2a3a5a', '#5a4a2a', '#4a2a4a']
/** Light, factory, smoked, dark. */
export const GLASS_SHADES: readonly number[] = [0.15, FACTORY_GLASS.opacity, 0.6, 0.85]
/**
 * The glass's opacity seen from the cab: the eye adapts to the tint, so it reads mostly from the outside. Scaled
 * down and capped, the darkest shade still lets the road read clearly.
 */
export const interiorGlassOpacity = (opacity: number): number => Math.min(opacity * 0.4, 0.25)

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
export const samePaint = (a: VehiclePaint, b: VehiclePaint): boolean => PAINT_PIECES.every((p) => same(a[p].color, b[p].color) && a[p].finish === b[p].finish)
export const sameMotifs = (a: readonly Motif[], b: readonly Motif[]): boolean => MOTIF_IDS.every((m) => a.includes(m) === b.includes(m))
export const sameGlass = (a: GlassTint, b: GlassTint): boolean => same(a.color, b.color) && a.opacity === b.opacity

/** A scheme: each piece's zones (`PIECE_ZONES` or a vehicle's own). */
export type PaintScheme = Record<PaintPiece, readonly PaletteKey[]>

/** Each painted zone's piece under a scheme and the motifs on; a zone missing from the map is fixed. */
export const zonePieces = (scheme: PaintScheme, motifs: readonly Motif[]): Map<PaletteKey, PaintPiece> => {
  const out = new Map<PaletteKey, PaintPiece>()
  for (const p of PAINT_PIECES) for (const z of scheme[p]) out.set(z, p)
  for (const m of motifs) for (const z of MOTIFS[m].zones) out.set(z, MOTIFS[m].piece)
  return out
}

/** One RGBA texel per cell: the color (sRGB) and the surface (green: roughness, blue: metalness, as three reads them). */
export interface PaletteTexels {
  color: Uint8Array
  surface: Uint8Array
}

export const createPaletteTexels = (): PaletteTexels => ({ color: new Uint8Array(PALETTE_CELLS * 4), surface: new Uint8Array(PALETTE_CELLS * 4) })

const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)

const put = (out: PaletteTexels, cell: number, color: string, roughness: number, metalness: number): void => {
  const hex = parseInt(color.slice(1, 7), 16)
  const i = cell * 4
  out.color[i] = (hex >> 16) & 255
  out.color[i + 1] = (hex >> 8) & 255
  out.color[i + 2] = hex & 255
  out.color[i + 3] = 255
  out.surface[i] = 0
  out.surface[i + 1] = byte(roughness)
  out.surface[i + 2] = byte(metalness)
  out.surface[i + 3] = 255
}

/**
 * Writes a vehicle's look into `out`: each painted zone in its piece's color and finish, each fixed zone as
 * `palette.json` has it. Unused cells black and rough.
 */
export const writePaletteTexels = (paint: VehiclePaint, motifs: readonly Motif[], scheme: PaintScheme = PIECE_ZONES, out: PaletteTexels = createPaletteTexels()): PaletteTexels => {
  const pieces = zonePieces(scheme, motifs)
  for (let c = 0; c < PALETTE_CELLS; c++) put(out, c, '#000000', 1, 0)
  for (const [zone, cell] of Object.entries(PALETTE) as [PaletteKey, PaletteCell][]) {
    const piece = pieces.get(zone)
    if (!piece) put(out, cell.cell, cell.color, cell.roughness, cell.metalness)
    else {
      const { roughness, metalness } = FINISH_SURFACE[paint[piece].finish]
      put(out, cell.cell, colorOf(paint, piece), roughness, metalness)
    }
  }
  return out
}
