import { FIFTH_WHEEL_STEP, isFifthWheel, type HitchKind, type HitchSpec, type Hitches } from '@/game/trailer/hitch'
import type { VehicleId } from '@/game/vehicle'
import { sameGlass, sameMotifs, samePaint, type GlassTint, type Motif, type VehiclePaint } from './paint'
import { themeLook, type ThemeId } from './themes'

/**
 * What the garage changes on a vehicle: its rear hitch (null: none), the gooseneck ball, the lamp colors, its fit-out
 * layout (null: it has none), its paint, motifs and glass (seen on a drawn vehicle only).
 */
export interface VehicleFit {
  hitch: HitchKind | null
  gooseneck: boolean
  headColor: string
  tailColor: string
  /** How smoked the head and tail lenses are (`LENS_SMOKES`): 0 clear. */
  headSmoke: number
  tailSmoke: number
  layout: string | null
  /** Cabinetry color of its fit-out. */
  furnitureColor: string
  paint: VehiclePaint
  /** The motifs on (among those its model is cut for). */
  motifs: readonly Motif[]
  glass: GlassTint
  /** Ink of the cockpit head-up display: its lines and text. */
  hudColor: string
}

/** What the garage changes on a trailer: its tail lamp color, its fit-out layout (null: it has none). */
export interface TrailerFit {
  tailColor: string
  layout: string | null
  furnitureColor: string
}

/** Factory lamp colors, lit. */
export const FACTORY_HEAD = '#fffbe8'
export const FACTORY_TAIL = '#ff2a1a'

/** Birch plywood, the cabinetry as built; presets offered first, any other color from the free picker. */
export const FACTORY_FURNITURE = '#e3cfa8'
export const FURNITURE_PALETTE: readonly string[] = [FACTORY_FURNITURE, '#f2efe8', '#b98b5a', '#7a5233', '#4a3a2e', '#6f7f6a', '#4f6f8f', '#2e3238']

/** Lamp presets offered first; any other color comes from the free picker. */
export const HEAD_PALETTE: readonly string[] = [FACTORY_HEAD, '#f4f8ff', '#ffd75a', '#ffb347', '#a8d8ff', '#c7a8ff']
export const TAIL_PALETTE: readonly string[] = [FACTORY_TAIL, '#c8100a', '#ff5a3c', '#ff3b8b', '#ff8a1a', '#b026ff']

/** Head-up display ink as built (white), then hologram blue, hacker green, amber; any other color from the free picker. */
export const FACTORY_HUD = '#ffffff'
export const HUD_PALETTE: readonly string[] = [FACTORY_HUD, '#4fd8ff', '#39ff6e', '#ffb32b']

/** Lit lens over unlit lens brightness: a dark lamp keeps a hint of its color. */
export const UNLIT_SHADE = 0.33

/**
 * Lens smoke: clear, smoked, dark; the share of light the tint takes. Unlit, a smoked lens goes near black; lit, the
 * lamp still shows through, dimmed.
 */
export const LENS_SMOKES: readonly number[] = [0, 0.75, 0.95]
/** Share of the smoke a lit lens keeps. */
export const LIT_SMOKE = 0.85

/**
 * Rear hitches each vehicle may wear, by build: a ball only where its mount sits near the ball height,
 * fifth wheels only on road tractors (an adjustable one only on the frame that clears both levels).
 * `null` is "none". `gooseneck`: a gooseneck ball may be fitted in the bed (or taken out).
 */
export const HITCH_OPTIONS: Record<VehicleId, { rear: readonly (HitchKind | null)[]; gooseneck: boolean }> = {
  gt3: { rear: [null], gooseneck: false },
  sedan: { rear: [null, 'ball'], gooseneck: false },
  van: { rear: [null, 'ball'], gooseneck: false },
  independent: { rear: [null, 'ball', 'hook', 'combined'], gooseneck: false },
  van4x4: { rear: [null, 'ball', 'hook', 'combined'], gooseneck: false },
  solidAxle: { rear: [null, 'ball', 'hook', 'combined'], gooseneck: true },
  pickup: { rear: [null, 'ball', 'hook', 'combined'], gooseneck: true },
  truck: { rear: [null, 'hook', 'combined'], gooseneck: false },
  rigidTruck: { rear: [null, 'hook', 'combined'], gooseneck: false },
  military: { rear: [null, 'hook', 'combined'], gooseneck: false },
  carrier: { rear: [null, 'hook'], gooseneck: false },
  bogieCarrier: { rear: [null, 'hook'], gooseneck: false },
  fastTracked: { rear: [null, 'hook'], gooseneck: false },
  fastBogie: { rear: [null, 'hook'], gooseneck: false },
  excavator: { rear: [null], gooseneck: false },
  crawler: { rear: [null, 'hook'], gooseneck: false },
  loader: { rear: [null, 'hook'], gooseneck: false },
  tractor: { rear: [null, 'fifthLow', 'fifthHigh'], gooseneck: false },
  heavyTractor: { rear: [null, 'fifthLow', 'fifthHigh', 'fifthCombined'], gooseneck: false },
}

/** The hitches a vehicle leaves the factory with. */
export interface FactoryHitches {
  hitch?: HitchSpec
  gooseneck?: HitchSpec
}

/** As built: its factory hitches and layout, its paint in its factory theme. */
export const factoryFit = (spec: FactoryHitches, layout: string | null = null, theme: ThemeId = 'factory'): VehicleFit => ({
  hitch: spec.hitch?.kind ?? null,
  gooseneck: spec.gooseneck !== undefined,
  headColor: FACTORY_HEAD,
  tailColor: FACTORY_TAIL,
  layout,
  furnitureColor: FACTORY_FURNITURE,
  hudColor: FACTORY_HUD,
  ...themeLook(theme),
})

export const factoryTrailerFit = (layout: string | null = null): TrailerFit => ({ tailColor: FACTORY_TAIL, layout, furnitureColor: FACTORY_FURNITURE })

/** Saddle height of a fifth wheel of `kind` fitted on the factory one's frame: an adjustable one rides at its high level. */
const saddleY = (factory: HitchSpec, kind: HitchKind): number => {
  const low = factory.mount.y - (factory.kind === 'fifthLow' ? 0 : FIFTH_WHEEL_STEP)
  return kind === 'fifthLow' ? low : low + FIFTH_WHEEL_STEP
}

/**
 * The hitches `fit` puts on a vehicle, chassis space: the factory mount, a fifth wheel's saddle at
 * its level. A vehicle without a factory hitch takes none.
 */
export const fitHitches = (spec: FactoryHitches, fit: VehicleFit): Hitches => {
  const out: Hitches = {}
  const factory = spec.hitch
  if (factory && fit.hitch) {
    const mount = isFifthWheel(fit.hitch) ? { ...factory.mount, y: saddleY(factory, fit.hitch) } : { ...factory.mount }
    out.hitch = { kind: fit.hitch, mount }
  }
  if (spec.gooseneck && fit.gooseneck) out.gooseneck = spec.gooseneck
  return out
}

export const sameHitches = (a: VehicleFit, b: VehicleFit): boolean => a.hitch === b.hitch && a.gooseneck === b.gooseneck

export const sameFit = (a: VehicleFit, b: VehicleFit): boolean =>
  sameHitches(a, b) && a.layout === b.layout && a.furnitureColor.toLowerCase() === b.furnitureColor.toLowerCase() && a.headColor.toLowerCase() === b.headColor.toLowerCase() && a.tailColor.toLowerCase() === b.tailColor.toLowerCase() && a.hudColor.toLowerCase() === b.hudColor.toLowerCase() && a.headSmoke === b.headSmoke && a.tailSmoke === b.tailSmoke && samePaint(a.paint, b.paint) && sameMotifs(a.motifs, b.motifs) && sameGlass(a.glass, b.glass)

export const sameTrailerFit = (a: TrailerFit, b: TrailerFit): boolean => a.layout === b.layout && a.furnitureColor.toLowerCase() === b.furnitureColor.toLowerCase() && a.tailColor.toLowerCase() === b.tailColor.toLowerCase()

/** The garage's fuel hose, in liters per minute: a high-flow pump, as at the fuel station. */
export const GARAGE_PUMP_RATE = 130
