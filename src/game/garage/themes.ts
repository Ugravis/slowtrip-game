import type { VehicleId } from '@/game/vehicle'
import { BODY_COLOR, FACTORY_GLASS, type GlassTint, type Motif, type PiecePaint, type VehiclePaint } from './paint'

/**
 * Looks the garage offers in one click: every piece's color and finish, the motifs on, the glass, the lamp lenses.
 * The player can then change any of it. Themes are generic unless `only` names their vehicles: a vehicle without a
 * piece ignores it, and a theme asking for a motif the vehicle lacks is not offered (`paintSpecs.ts`). A vehicle's
 * factory look is one of them. Chrome is a player's option: keep it off factory looks.
 *
 * To change a theme's colors: edit its entry in `THEMES` (`#rrggbb`, or `BODY_COLOR` to follow the body).
 */
export type ThemeId = 'factory' | 'ranch' | 'worksite' | 'expedition' | 'polar' | 'forest' | 'fullBlack'

export interface Theme {
  /** Over `THEME_BASE`: only what differs. */
  paint: Partial<VehiclePaint>
  motifs: readonly Motif[]
  glass?: GlassTint
  /** Smoked lamp lenses (`LENS_SMOKES`): none when absent. */
  smoke?: { head: number; tail: number }
  /** The vehicles it is offered on; all of them when absent. */
  only?: readonly VehicleId[]
}

const p = (color: string, finish: PiecePaint['finish']): PiecePaint => ({ color, finish })

/** What a theme doesn't say: the pickup as it leaves the factory, a motif's piece in the body color. */
export const THEME_BASE: VehiclePaint = {
  body: p('#a8432e', 'gloss'),
  upper: p(BODY_COLOR, 'gloss'),
  accent: p('#f2f1ec', 'gloss'),
  cladding: p('#1b1c1f', 'matte'),
  bumpers: p('#b9bec5', 'metallic'),
  rims: p('#8e939a', 'metallic'),
  interior: p('#2e2f33', 'matte'),
  seats: p('#4a4a4f', 'matte'),
  protection: p('#2b2b2d', 'matte'),
  frame: p('#5d636b', 'satin'),
  hooks: p('#c0212b', 'satin'),
}

export const THEMES: Record<ThemeId, Theme> = {
  factory: { paint: {}, motifs: [] },
  ranch: { paint: { body: p('#a3262a', 'gloss'), accent: p('#f2f1ec', 'gloss'), bumpers: p('#c8cdd3', 'chrome'), interior: p('#5a4030', 'matte'), seats: p('#8a5a36', 'satin') }, motifs: ['twoTone'] },
  worksite: {
    paint: { body: p('#f2f1ec', 'gloss'), bumpers: p('#1b1c1f', 'matte'), rims: p('#5d636b', 'satin'), hooks: p('#e0701c', 'satin') },
    motifs: [],
  },
  expedition: {
    paint: { body: p('#c9b48a', 'satin'), bumpers: p('#1b1c1f', 'matte'), rims: p('#1d1e21', 'satin'), protection: p('#2b2b2d', 'matte'), hooks: p('#e0701c', 'satin'), seats: p('#5d5a40', 'matte') },
    motifs: [],
  },
  polar: {
    paint: { body: p('#e0601c', 'gloss'), upper: p('#f2f1ec', 'gloss'), bumpers: p('#1b1c1f', 'matte'), rims: p('#f2f1ec', 'satin'), protection: p('#2b2b2d', 'matte'), hooks: p('#e3b43a', 'satin'), seats: p('#1b1c1f', 'matte') },
    motifs: ['upperContrast'],
  },
  forest: { paint: { body: p('#2f4a32', 'gloss'), upper: p('#f2f1ec', 'gloss'), seats: p('#b8a88a', 'matte') }, motifs: ['upperContrast'] },
  fullBlack: {
    paint: { body: p('#1d1e21', 'gloss'), bumpers: p('#1d1e21', 'satin'), rims: p('#1d1e21', 'satin'), frame: p('#1d1e21', 'satin'), seats: p('#1b1c1f', 'matte') },
    motifs: [],
    glass: { color: '#3a3a3c', opacity: 0.6 },
    smoke: { head: 0.75, tail: 0.75 },
  },
}
export const THEME_IDS = Object.keys(THEMES) as ThemeId[]

/** What a theme sets on a fit. */
export interface ThemeLook {
  paint: VehiclePaint
  motifs: readonly Motif[]
  glass: GlassTint
  headSmoke: number
  tailSmoke: number
}

/** A theme in full: its paint over the base, its motifs, its glass (the factory one if it says none), its lenses. */
export const themeLook = (id: ThemeId): ThemeLook => {
  const t = THEMES[id]
  return { paint: { ...THEME_BASE, ...t.paint }, motifs: t.motifs, glass: t.glass ?? FACTORY_GLASS, headSmoke: t.smoke?.head ?? 0, tailSmoke: t.smoke?.tail ?? 0 }
}
