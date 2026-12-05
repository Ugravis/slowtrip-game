import { BLUEPRINT_LAYERS, type BlueprintLayer } from '@/game/blueprint'
import type { MessageKey } from '@/i18n'

/** How a layer is drawn, which its legend swatch shows: a filled solid, a dashed outline, a marker... */
export type LayerMark = 'solid' | 'outline' | 'dashed' | 'marker' | 'dot' | 'spring' | 'rod' | 'wheel'

interface LayerStyle {
  /** Line color on the dark sheet, and on the light one when it needs another. */
  dark: string
  light?: string
  /** Fill strength of the solids. */
  fill: number
  mark: LayerMark
}

/**
 * Each layer's look. The engine is the blue it glows running in the game, like its compartment; springs
 * keep the game's red, fuel its amber, the center of mass its yellow ball.
 */
export const LAYER_STYLES: Record<BlueprintLayer, LayerStyle> = {
  body: { dark: '#9fb3c8', light: '#4f6378', fill: 0.04, mark: 'outline' },
  bay: { dark: '#2a6fdb', fill: 0, mark: 'dashed' },
  cargo: { dark: '#4cc38a', light: '#1f8f5a', fill: 0.06, mark: 'dashed' },
  // Every piece of a fit-out in one wood color.
  fitout: { dark: '#c8875a', light: '#8f5527', fill: 0.3, mark: 'solid' },
  frame: { dark: '#8a9bb0', light: '#5d6e82', fill: 0.25, mark: 'solid' },
  stand: { dark: '#b0a48a', light: '#7a6c4e', fill: 0.35, mark: 'solid' },
  ramp: { dark: '#8d949c', light: '#5c636b', fill: 0.35, mark: 'solid' },
  fuel: { dark: '#d9a21b', light: '#b07f00', fill: 0.3, mark: 'solid' },
  axle: { dark: '#a7b1bd', light: '#6d7884', fill: 0.3, mark: 'solid' },
  suspension: { dark: '#e0483a', light: '#c8301f', fill: 0, mark: 'spring' },
  wheel: { dark: '#dce3ea', light: '#3f4a57', fill: 0.12, mark: 'wheel' },
  halfShaft: { dark: '#c4cfdb', light: '#6b7785', fill: 0, mark: 'rod' },
  propshaft: { dark: '#f4f7fa', light: '#1d2733', fill: 0, mark: 'rod' },
  differential: { dark: '#f08a30', light: '#d06a10', fill: 0.5, mark: 'solid' },
  transfer: { dark: '#a98bf0', light: '#7a55d6', fill: 0.45, mark: 'solid' },
  gearbox: { dark: '#3fc1d9', light: '#1694ab', fill: 0.45, mark: 'solid' },
  hydraulic: { dark: '#6fa8ff', light: '#2a5fc0', fill: 0.4, mark: 'solid' },
  engine: { dark: '#2a6fdb', fill: 0.55, mark: 'solid' },
  winch: { dark: '#ff6fae', light: '#d63c82', fill: 0, mark: 'marker' },
  hitch: { dark: '#ffd23f', light: '#b48c00', fill: 0, mark: 'marker' },
  coupler: { dark: '#7ee0ff', light: '#0e8fb8', fill: 0, mark: 'marker' },
  towPoint: { dark: '#f2f2f2', light: '#333a42', fill: 0, mark: 'marker' },
  centerOfMass: { dark: '#f0c419', light: '#e0b000', fill: 1, mark: 'dot' },
}

/** Opacity of a layer unchecked in the legend. */
export const DIMMED = 0.07

/** Per-layer rules: colors (dark, then light overrides), dashes, then the dimmed layers. */
export const layerCss = (dimmed: ReadonlySet<BlueprintLayer>): string => {
  const entries = Object.entries(LAYER_STYLES) as [BlueprintLayer, LayerStyle][]
  const colors = entries.map(([l, s]) => `.bp-l-${l}{--c:${s.dark};--fo:${s.fill}}`).join('')
  const light = entries
    .filter(([, s]) => s.light)
    .map(([l, s]) => `[data-theme=light] .bp-l-${l}{--c:${s.light}}`)
    .join('')
  const dashed = entries.filter(([, s]) => s.mark === 'dashed').map(([l]) => `.bp-l-${l} rect`)
  const dash = dashed.length ? `${dashed.join(',')}{stroke-dasharray:5 3}` : ''
  const dim = dimmed.size ? `${[...dimmed].map((l) => `.bp-l-${l}`).join(',')}{opacity:${DIMMED}}` : ''
  return colors + light + dash + dim
}

export type LegendGroupId = 'structure' | 'powertrain' | 'running' | 'equipment' | 'marks' | 'fitout'

/** The legend's sections: every layer in one. */
const GROUP_OF: Record<BlueprintLayer, LegendGroupId> = {
  body: 'structure',
  bay: 'structure',
  cargo: 'structure',
  fitout: 'fitout',
  frame: 'structure',
  stand: 'structure',
  ramp: 'structure',
  engine: 'powertrain',
  gearbox: 'powertrain',
  hydraulic: 'powertrain',
  transfer: 'powertrain',
  propshaft: 'powertrain',
  differential: 'powertrain',
  halfShaft: 'powertrain',
  wheel: 'running',
  suspension: 'running',
  axle: 'running',
  fuel: 'equipment',
  winch: 'equipment',
  hitch: 'equipment',
  coupler: 'equipment',
  towPoint: 'equipment',
  centerOfMass: 'marks',
}

// The fit-out last: few vehicles have one.
const GROUP_ORDER: LegendGroupId[] = ['powertrain', 'running', 'structure', 'equipment', 'marks', 'fitout']

/** Sections in order, their layers front to back (as stacked in the drawings). */
export const LEGEND_GROUPS: { id: LegendGroupId; label: MessageKey; layers: BlueprintLayer[] }[] = GROUP_ORDER.map((id) => ({
  id,
  label: `bp.group.${id}`,
  layers: [...BLUEPRINT_LAYERS].reverse().filter((l) => GROUP_OF[l] === id),
}))

const inGroups = (...ids: LegendGroupId[]): BlueprintLayer[] => BLUEPRINT_LAYERS.filter((l) => ids.includes(GROUP_OF[l]))

/** Legend presets: the layers each one shows, the rest dimmed. */
export const PRESETS: { id: string; label: MessageKey; layers: readonly BlueprintLayer[] }[] = [
  { id: 'all', label: 'bp.preset.all', layers: BLUEPRINT_LAYERS },
  { id: 'powertrain', label: 'bp.preset.powertrain', layers: [...inGroups('powertrain'), 'wheel', 'bay'] },
  { id: 'running', label: 'bp.preset.running', layers: [...inGroups('running'), 'frame', 'halfShaft'] },
  { id: 'structure', label: 'bp.preset.structure', layers: inGroups('structure') },
  { id: 'towing', label: 'bp.preset.towing', layers: ['hitch', 'coupler', 'towPoint', 'winch', 'frame', 'wheel', 'centerOfMass'] },
  { id: 'none', label: 'bp.preset.none', layers: [] },
]
