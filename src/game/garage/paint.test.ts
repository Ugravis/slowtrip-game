import { describe, expect, it } from 'vitest'
import { VEHICLES, prodOf, type VehicleId } from '@/game/vehicle'
import { factoryFit, sameFit } from './fit'
import { PALETTE_STAMP, paletteUse, stampMismatch } from './paletteCells'
import { BODY_COLOR, FINISH_SURFACE, GLASS_SHADES, interiorGlassOpacity, MOTIFS, PAINT_PIECES, PALETTE, PALETTE_CELLS, PIECE_SWATCHES, PIECE_ZONES, writePaletteTexels } from './paint'
import { PAINTED_IDS, themesOf } from './paintSpecs'
import { THEMES, THEME_IDS, themeLook } from './themes'

const texel = (data: Uint8Array, cell: number) => Array.from(data.slice(cell * 4, cell * 4 + 4))
const rgb = (hex: string) => {
  const h = parseInt(hex.slice(1), 16)
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255, 255]
}
const surface = (finish: keyof typeof FINISH_SURFACE) => [0, Math.round(FINISH_SURFACE[finish].roughness * 255), Math.round(FINISH_SURFACE[finish].metalness * 255), 255]
const factory = themeLook('factory')

describe('garage paint', () => {
  it('gives every zone its own cell inside the texture', () => {
    const cells = Object.values(PALETTE).map((p) => p.cell)
    expect(new Set(cells).size).toBe(cells.length)
    for (const c of cells) expect(c).toBeLessThan(PALETTE_CELLS)
  })

  it('puts each zone in one piece at most, and motif zones in a piece while their motif is off', () => {
    const zones = PAINT_PIECES.flatMap((p) => PIECE_ZONES[p])
    expect(new Set(zones).size).toBe(zones.length)
    for (const m of Object.values(MOTIFS)) for (const z of m.zones) expect(zones).toContain(z)
  })

  it('paints every zone of a piece in its color and finish; fixed zones as palette.json has them', () => {
    const paint = { ...factory.paint, seats: { color: '#102030', finish: 'metallic' as const } }
    const out = writePaletteTexels(paint, [])
    for (const z of PIECE_ZONES.seats) {
      expect(texel(out.color, PALETTE[z].cell)).toEqual([0x10, 0x20, 0x30, 255])
      expect(texel(out.surface, PALETTE[z].cell)).toEqual(surface('metallic'))
    }
    for (const z of PIECE_ZONES.interior) expect(texel(out.color, PALETTE[z].cell)).toEqual(rgb(factory.paint.interior.color))
    expect(texel(out.color, PALETTE.tyre.cell)).toEqual(rgb(PALETTE.tyre.color))
  })

  it('moves a motif\'s zones to its piece only while it is on', () => {
    const paint = { ...factory.paint, body: { color: '#aa0000', finish: 'gloss' as const }, accent: { color: '#00bb00', finish: 'satin' as const } }
    const off = writePaletteTexels(paint, [])
    const on = writePaletteTexels(paint, ['twoTone'])
    expect(texel(off.color, PALETTE.accent1.cell)).toEqual(rgb('#aa0000'))
    expect(texel(on.color, PALETTE.accent1.cell)).toEqual(rgb('#00bb00'))
    expect(texel(on.surface, PALETTE.accent1.cell)).toEqual(surface('satin'))
    expect(texel(on.color, PALETTE.paint.cell)).toEqual(rgb('#aa0000'))
  })

  it('gives a piece following the body the body\'s color, in its own finish', () => {
    const paint = { ...factory.paint, body: { color: '#123456', finish: 'gloss' as const }, upper: { color: BODY_COLOR, finish: 'matte' as const } }
    const out = writePaletteTexels(paint, ['upperContrast'])
    expect(texel(out.color, PALETTE.upper.cell)).toEqual(rgb('#123456'))
    expect(texel(out.surface, PALETTE.upper.cell)).toEqual(surface('matte'))
  })

  it('has themes and swatches in plain colors', () => {
    const hex = /^#[0-9a-f]{6}$/
    for (const id of THEME_IDS) {
      const { paint } = themeLook(id)
      expect(paint.body.color).toMatch(hex)
      for (const p of PAINT_PIECES) expect(paint[p].color === BODY_COLOR || hex.test(paint[p].color)).toBe(true)
    }
    for (const p of PAINT_PIECES) for (const c of PIECE_SWATCHES[p]) expect(c).toMatch(hex)
    expect(Object.keys(THEMES)).toContain('factory')
  })

  it('tells a repainted, re-patterned or retinted fit from the factory one', () => {
    const fit = factoryFit(VEHICLES.pickup.spec)
    expect(sameFit(fit, { ...fit, paint: { ...fit.paint, body: { ...fit.paint.body, color: fit.paint.body.color.toUpperCase() } } })).toBe(true)
    expect(sameFit(fit, { ...fit, paint: { ...fit.paint, rims: { ...fit.paint.rims, finish: 'matte' } } })).toBe(false)
    expect(sameFit(fit, { ...fit, motifs: ['twoTone'] })).toBe(false)
    expect(sameFit(fit, { ...fit, glass: { ...fit.glass, opacity: 0.85 } })).toBe(false)
    expect(sameFit(fit, { ...fit, tailSmoke: 0.5 })).toBe(false)
  })

  it('finds a test vehicle\'s drawn one: its looks are what the garage shows for it', () => {
    expect(prodOf('solidAxle')).toBe('pickup')
    expect(prodOf('pickup')).toBeUndefined()
  })

  it('keeps chrome off the factory look: a player option', () => {
    for (const p of PAINT_PIECES) expect(factory.paint[p].finish).not.toBe('chrome')
  })

  it('offers a theme scoped by `only` to its vehicles alone', () => {
    const theme = THEMES.polar as { only?: readonly VehicleId[] }
    const before = theme.only
    theme.only = ['pickup']
    try {
      expect(themesOf('pickup')).toContain('polar')
      expect(themesOf(PAINTED_IDS.find((id) => id !== 'pickup')!)).not.toContain('polar')
    } finally {
      theme.only = before
    }
  })
})

describe('palette cells', () => {
  const u = (cell: number) => (cell + 0.5) / PALETTE_CELLS

  it('reads keys on cell centers and counts the rest as strays', () => {
    const free = PALETTE_CELLS - 1
    const use = paletteUse([u(PALETTE.paint.cell), 0.5, u(PALETTE.paint.cell), 0.5, u(PALETTE.rim.cell) + 0.3 / PALETTE_CELLS, 0.5, 1.2, 0.5, u(free), 0.5])
    expect(Object.fromEntries(use.keys)).toEqual({ paint: 2 })
    expect(use.stray).toBe(3)
  })

  it('flags a model stamped from another palette', () => {
    expect(stampMismatch(PALETTE_STAMP)).toBeNull()
    expect(stampMismatch(undefined)).not.toBeNull()
    expect(stampMismatch({ ...PALETTE_STAMP, keys: { ...PALETTE_STAMP.keys, paint: 31 } })).toContain('paint')
    expect(stampMismatch({ ...PALETTE_STAMP, keys: { ...PALETTE_STAMP.keys, extra: 30 } })).toContain('extra')
  })
})

describe('interiorGlassOpacity', () => {
  it('keeps every shade lighter from the cab, in the same order, never past the cap', () => {
    let previous = 0
    for (const shade of GLASS_SHADES) {
      const inside = interiorGlassOpacity(shade)
      expect(inside).toBeLessThan(shade)
      expect(inside).toBeLessThanOrEqual(0.25)
      expect(inside).toBeGreaterThanOrEqual(previous)
      previous = inside
    }
  })
})
