import { useState, type ReactNode } from 'react'
import type { GarageFocus } from '@/game/camera/garageCamera'
import {
  BODY_COLOR,
  FACTORY_FURNITURE,
  FACTORY_GLASS,
  FACTORY_HEAD,
  FACTORY_HUD,
  FACTORY_TAIL,
  FINISHES,
  FURNITURE_PALETTE,
  GLASS_PALETTE,
  GLASS_SHADES,
  HEAD_PALETTE,
  HUD_PALETTE,
  HITCH_OPTIONS,
  LENS_SMOKES,
  PIECE_SIDE,
  TAIL_PALETTE,
  colorOf,
  paintSpecOf,
  sameGlass,
  sameMotifs,
  samePaint,
  shownPieces,
  themeLook,
  themesOf,
  type PaintPiece,
  type PaintSide,
  type PiecePaint,
  type ThemeId,
  type VehicleFit,
} from '@/game/garage'
import { layoutsOf } from '@/game/interior'
import { trailerModelOf, type HitchKind, type TrailerUnitId } from '@/game/trailer'
import { modelOf, prodOf, tierOf, type VehicleId, type VehicleUnitId } from '@/game/vehicle'
import { useT, type MessageKey } from '@/i18n'
import { useFitStore } from '@/state/fitStore'
import { fitAllHuds, fitTrailer, fitVehicle } from '@/state/garageActions'
import { useTrailerStore } from '@/state/trailerStore'
import { ColorChoice } from './ColorChoice'
import { LayoutCards } from './LayoutCards'

export type GarageSection = 'theme' | 'paint' | 'interior' | 'motifs' | 'glass' | 'hud' | 'hitch' | 'head' | 'tail' | 'fitout' | 'furniture' | 'trailerFitout' | 'trailerFurniture' | 'trailerTail'

/** What the look sections show for a vehicle: its own; a test vehicle's drawn one; none when it has none. */
const looksOf = (vehicle: VehicleUnitId): VehicleId | undefined => {
  const model = modelOf(vehicle)
  return tierOf(model) === 'dev' ? prodOf(model) : model
}

/**
 * The sections of a tab: the fit-out one only where the body has layouts to choose from. The look (theme, paint,
 * patterns, glass) as the drawn vehicle has it, greyed out on a test (dev) one; none on a test vehicle not drawn yet.
 */
export const vehicleSections = (vehicle: VehicleUnitId): readonly GarageSection[] => {
  const looks = looksOf(vehicle)
  return [
    ...(layoutsOf(modelOf(vehicle)).length > 1 ? (['fitout', 'furniture'] as const) : []),
    ...(looks ? (['theme', 'paint', 'interior'] as const) : []),
    ...(looks && paintSpecOf(looks).motifs.length > 0 ? (['motifs'] as const) : []),
    ...(looks ? (['glass'] as const) : []),
    'hud',
    'hitch',
    'head',
    'tail',
  ]
}
export const trailerSections = (trailer: TrailerUnitId): readonly GarageSection[] => [...(layoutsOf(trailerModelOf(trailer)).length > 1 ? (['trailerFitout', 'trailerFurniture'] as const) : []), 'trailerTail']

/** What the camera frames while a section is unfolded. */
export const SECTION_FOCUS: Record<GarageSection, GarageFocus> = { theme: 'overview', paint: 'overview', interior: 'overview', motifs: 'overview', glass: 'overview', hud: 'hud', hitch: 'hitch', head: 'head', tail: 'tail', fitout: 'fitout', furniture: 'fitout', trailerFitout: 'fitout', trailerFurniture: 'fitout', trailerTail: 'tail' }

const TITLES: Record<GarageSection, MessageKey> = {
  theme: 'garage.section.theme',
  paint: 'garage.section.paint',
  interior: 'garage.section.interior',
  motifs: 'garage.section.motifs',
  glass: 'garage.section.glass',
  hud: 'garage.section.hud',
  hitch: 'garage.section.hitch',
  head: 'garage.section.head',
  tail: 'garage.section.tail',
  fitout: 'garage.section.fitout',
  furniture: 'garage.section.furniture',
  trailerFurniture: 'garage.section.furniture',
  trailerFitout: 'garage.section.fitout',
  trailerTail: 'garage.section.tail',
}

interface FoldProps {
  id: GarageSection
  open: ReadonlySet<GarageSection>
  onToggle: (id: GarageSection) => void
  children: ReactNode
  /** Shown after the title: the current choice. */
  summary?: ReactNode
  /** Greyed out: it still unfolds to show its options, which can't be used. `summary` says why. */
  disabled?: boolean
}

/** One option, folded to its title or unfolded to its choices; the body slides open and shut. */
const Fold = ({ id, open, onToggle, children, summary, disabled = false }: FoldProps) => {
  const t = useT()
  const unfolded = open.has(id)
  return (
    <section className={`garage__fold ${unfolded ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''}`}>
      <button className="garage__fold-head" aria-expanded={unfolded} onClick={() => onToggle(id)}>
        <span>{t(TITLES[id])}</span>
        <span className="garage__fold-summary">{summary}</span>
        <span className="garage__chevron" aria-hidden>
          ›
        </span>
      </button>
      <div className="garage__fold-body" inert={!unfolded || disabled}>
        <div className="garage__fold-inner">{children}</div>
      </div>
    </section>
  )
}

const Dot = ({ color }: { color: string }) => <span className="garage__dot" style={{ background: color }} />

/** A row of exclusive choices under a category title. */
const Choices = <T,>({ title, options, value, label, onPick }: { title: string; options: readonly T[]; value: T; label: (v: T) => string; onPick: (v: T) => void }) => (
  <div className="garage__category">
    <h4>{title}</h4>
    <div className="garage__chips" role="radiogroup" aria-label={title}>
      {options.map((o) => (
        <button key={String(o)} role="radio" aria-checked={o === value} className={`garage__chip ${o === value ? 'is-on' : ''}`} onClick={() => onPick(o)}>
          {label(o)}
        </button>
      ))}
    </div>
  </div>
)

/** A dot per piece, the theme's main colors. */
const ThemeDots = ({ id }: { id: ThemeId }) => {
  const { paint, motifs } = themeLook(id)
  const pieces: PaintPiece[] = ['body', ...(motifs.includes('upperContrast') ? (['upper'] as const) : []), ...(motifs.includes('twoTone') ? (['accent'] as const) : []), 'bumpers', 'rims']
  return (
    <span className="garage__theme-dots">
      {pieces.map((p) => (
        <Dot key={p} color={colorOf(paint, p)} />
      ))}
    </span>
  )
}

/** The theme the fit wears as is, if any, among those `model` offers. */
const themeOfFit = (model: VehicleId, fit: VehicleFit): ThemeId | null =>
  themesOf(model).find((id) => {
    const look = themeLook(id)
    return samePaint(look.paint, fit.paint) && sameMotifs(look.motifs, fit.motifs) && sameGlass(look.glass, fit.glass) && look.headSmoke === fit.headSmoke && look.tailSmoke === fit.tailSmoke
  }) ?? null

/** Ready-made looks: every piece, the patterns and the glass at once. */
const ThemeOptions = ({ vehicle, model }: { vehicle: VehicleUnitId; model: VehicleId }) => {
  const t = useT()
  const fit = useFitStore((s) => s.vehicles[vehicle])
  const current = themeOfFit(model, fit)
  return (
    <div className="garage__chips" role="radiogroup" aria-label={t('garage.section.theme')}>
      {themesOf(model).map((id) => (
        <button key={id} role="radio" aria-checked={id === current} className={`garage__chip garage__chip--theme ${id === current ? 'is-on' : ''}`} onClick={() => fitVehicle(themeLook(id))}>
          <ThemeDots id={id} />
          {t(`garage.theme.${id}`)}
        </button>
      ))}
    </div>
  )
}

/** A drawn vehicle's paint on one side (exterior or interior), piece by piece: color (or the body's) and finish. */
const PaintOptions = ({ vehicle, model, side }: { vehicle: VehicleUnitId; model: VehicleId; side: PaintSide }) => {
  const t = useT()
  const paint = useFitStore((s) => s.vehicles[vehicle].paint)
  const motifs = useFitStore((s) => s.vehicles[vehicle].motifs)
  const pieces = shownPieces(model, motifs).filter((p) => PIECE_SIDE[p] === side)
  const [picked, setPiece] = useState<PaintPiece>(pieces[0] ?? 'body')
  const piece = pieces.includes(picked) ? picked : (pieces[0] ?? 'body')
  const spec = paintSpecOf(model)
  const current = paint[piece]
  const factory = themeLook(spec.factory).paint
  const factoryColor = colorOf({ ...factory, body: paint.body }, piece)
  const follows = piece !== 'body' && current.color === BODY_COLOR
  const shown = colorOf(paint, piece)
  const palette = [factoryColor, ...spec.swatches[piece].filter((c) => c.toLowerCase() !== factoryColor.toLowerCase())]
  const set = (patch: Partial<PiecePaint>) => fitVehicle({ paint: { ...paint, [piece]: { ...current, ...patch } } })
  return (
    <>
      <Choices title={t('garage.paint.part')} options={pieces} value={piece} label={(p) => t(`garage.paint.piece.${p}`)} onPick={setPiece} />
      {piece !== 'body' && (
        <div className="garage__chips">
          <button className={`garage__chip ${follows ? 'is-on' : ''}`} aria-pressed={follows} onClick={() => set({ color: follows ? paint.body.color : BODY_COLOR })}>
            <Dot color={paint.body.color} />
            {t('garage.paint.followBody')}
          </button>
        </div>
      )}
      <ColorChoice label={t(`garage.paint.piece.${piece}`)} value={shown} idle={follows} palette={palette} factory={factoryColor} onChange={(color) => set({ color })} />
      <Choices title={t('garage.paint.finish')} options={FINISHES} value={current.finish} label={(f) => t(`garage.paint.finish.${f}`)} onPick={(finish) => set({ finish })} />
    </>
  )
}

/** The patterns the model is cut for, each on or off. */
const MotifOptions = ({ vehicle, model }: { vehicle: VehicleUnitId; model: VehicleId }) => {
  const t = useT()
  const motifs = useFitStore((s) => s.vehicles[vehicle].motifs)
  return (
    <div className="garage__chips">
      {paintSpecOf(model).motifs.map((m) => {
        const on = motifs.includes(m)
        return (
          <button key={m} className={`garage__chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => fitVehicle({ motifs: on ? motifs.filter((x) => x !== m) : [...motifs, m] })}>
            {t(`garage.motif.${m}`)}
          </button>
        )
      })}
    </div>
  )
}

const SHADE_KEYS = ['light', 'factory', 'smoked', 'dark'] as const

/** A drawn vehicle's window glass: its tint and shade. */
const GlassOptions = ({ vehicle }: { vehicle: VehicleUnitId }) => {
  const t = useT()
  const glass = useFitStore((s) => s.vehicles[vehicle].glass)
  const shadeName = (o: number) => t(`garage.glass.shade.${SHADE_KEYS[GLASS_SHADES.indexOf(o)] ?? 'factory'}`)
  return (
    <>
      <ColorChoice label={t('garage.glass.tint')} value={glass.color} palette={GLASS_PALETTE} factory={FACTORY_GLASS.color} onChange={(color) => fitVehicle({ glass: { ...glass, color } })} />
      <Choices title={t('garage.glass.shade')} options={GLASS_SHADES} value={glass.opacity} label={shadeName} onPick={(opacity) => fitVehicle({ glass: { ...glass, opacity } })} />
    </>
  )
}

/** The head-up display's ink, this vehicle's; a secondary button gives it to every vehicle. */
const HudOptions = ({ vehicle }: { vehicle: VehicleUnitId }) => {
  const t = useT()
  const color = useFitStore((s) => s.vehicles[vehicle].hudColor)
  const everywhere = useFitStore((s) => Object.values(s.vehicles).every((f) => f.hudColor === color))
  return (
    <>
      <ColorChoice label={t('garage.section.hud')} value={color} palette={HUD_PALETTE} factory={FACTORY_HUD} onChange={(hudColor) => fitVehicle({ hudColor })} />
      <button className="garage__button garage__apply-all" disabled={everywhere} onClick={() => fitAllHuds(color)}>
        {t('garage.hud.applyAll')}
      </button>
    </>
  )
}

interface Props {
  open: ReadonlySet<GarageSection>
  onToggle: (id: GarageSection) => void
}

/** The vehicle's customization: its hitches (rear, gooseneck), its lamps. */
export const VehicleOptions = ({ vehicle, open, onToggle }: Props & { vehicle: VehicleUnitId }) => {
  const t = useT()
  const fit = useFitStore((s) => s.vehicles[vehicle])
  const coupled = useTrailerStore((s) => s.coupled)
  const options = HITCH_OPTIONS[modelOf(vehicle)]
  const rearName = (kind: HitchKind | null) => (kind ? t(`trailer.hitch.${kind}` as MessageKey) : t('garage.hitch.none'))
  const gooseName = (on: boolean) => (on ? t('garage.hitch.gooseneckBall') : t('garage.hitch.none'))
  const fold = { open, onToggle }
  const summary = [...(fit.hitch ? [rearName(fit.hitch)] : []), ...(fit.gooseneck ? [t('trailer.hitch.gooseneck')] : [])].join(' + ') || t('garage.hitch.none')
  const smokeName = (smoke: number) => t(`garage.lens.smoke.${LENS_SMOKES.indexOf(smoke) as 0 | 1 | 2}`)
  const layoutName = (id: string | null) => t(`fitout.${modelOf(vehicle)}.${id}.name` as MessageKey)
  // A test vehicle has no paint to show: its drawn vehicle's options, greyed out (they unfold, to be seen); none
  // when it has no drawn vehicle yet (nothing tells what its model will have).
  const dev = tierOf(modelOf(vehicle)) === 'dev'
  const looks = looksOf(vehicle)
  const devNote = <span className="garage__note">{t('garage.devOnly')}</span>
  return (
    <>
      {layoutsOf(modelOf(vehicle)).length > 1 && (
        <Fold id="fitout" {...fold} summary={fit.layout ? layoutName(fit.layout) : undefined}>
          <LayoutCards host={vehicle} value={fit.layout} onPick={(layout) => fitVehicle({ layout })} />
        </Fold>
      )}
      {layoutsOf(modelOf(vehicle)).length > 1 && (
        <Fold id="furniture" {...fold} summary={<Dot color={fit.furnitureColor} />}>
          <ColorChoice label={t('garage.section.furniture')} value={fit.furnitureColor} palette={FURNITURE_PALETTE} factory={FACTORY_FURNITURE} onChange={(furnitureColor) => fitVehicle({ furnitureColor })} />
        </Fold>
      )}
      {looks && (
        <>
          <Fold id="theme" {...fold} disabled={dev} summary={dev ? devNote : t(`garage.theme.${themeOfFit(looks, fit) ?? 'custom'}`)}>
            <ThemeOptions vehicle={vehicle} model={looks} />
          </Fold>
          <Fold id="paint" {...fold} disabled={dev} summary={dev ? devNote : <Dot color={fit.paint.body.color} />}>
            <PaintOptions vehicle={vehicle} model={looks} side="outside" />
          </Fold>
          <Fold id="interior" {...fold} disabled={dev} summary={dev ? devNote : <Dot color={colorOf(fit.paint, 'interior')} />}>
            <PaintOptions vehicle={vehicle} model={looks} side="inside" />
          </Fold>
          {paintSpecOf(looks).motifs.length > 0 && (
            <Fold id="motifs" {...fold} disabled={dev} summary={dev ? devNote : fit.motifs.map((m) => t(`garage.motif.${m}`)).join(' + ') || t('garage.motif.none')}>
              <MotifOptions vehicle={vehicle} model={looks} />
            </Fold>
          )}
          <Fold id="glass" {...fold} disabled={dev} summary={dev ? devNote : <Dot color={fit.glass.color} />}>
            <GlassOptions vehicle={vehicle} />
          </Fold>
        </>
      )}
      <Fold id="hud" {...fold} summary={<Dot color={fit.hudColor} />}>
        <HudOptions vehicle={vehicle} />
      </Fold>
      <Fold id="hitch" {...fold} summary={summary}>
        {options.rear.length < 2 && !options.gooseneck ? (
          <p className="garage__note">{t('garage.hitch.unavailable')}</p>
        ) : (
          <>
            {options.rear.length > 1 && <Choices title={t('garage.hitch.rear')} options={options.rear} value={fit.hitch} label={rearName} onPick={(hitch) => fitVehicle({ hitch })} />}
            {options.gooseneck && <Choices title={t('trailer.hitch.gooseneck')} options={[false, true]} value={fit.gooseneck} label={gooseName} onPick={(gooseneck) => fitVehicle({ gooseneck })} />}
            {coupled && <p className="garage__note garage__note--warn">{t('garage.hitch.uncoupleWarning')}</p>}
          </>
        )}
      </Fold>
      <Fold id="head" {...fold} summary={<Dot color={fit.headColor} />}>
        <ColorChoice label={t('garage.section.head')} value={fit.headColor} palette={HEAD_PALETTE} factory={FACTORY_HEAD} onChange={(headColor) => fitVehicle({ headColor })} />
        <Choices title={t('garage.lens.smoke')} options={LENS_SMOKES} value={fit.headSmoke} label={smokeName} onPick={(headSmoke) => fitVehicle({ headSmoke })} />
      </Fold>
      <Fold id="tail" {...fold} summary={<Dot color={fit.tailColor} />}>
        <ColorChoice label={t('garage.section.tail')} value={fit.tailColor} palette={TAIL_PALETTE} factory={FACTORY_TAIL} onChange={(tailColor) => fitVehicle({ tailColor })} />
        <Choices title={t('garage.lens.smoke')} options={LENS_SMOKES} value={fit.tailSmoke} label={smokeName} onPick={(tailSmoke) => fitVehicle({ tailSmoke })} />
      </Fold>
    </>
  )
}

/** The trailer's customization: its tail lamps; a note once the hitch change uncoupled it. */
export const TrailerOptions = ({ trailer, open, onToggle }: Props & { trailer: TrailerUnitId }) => {
  const t = useT()
  const fit = useFitStore((s) => s.trailers[trailer])
  const coupled = useTrailerStore((s) => s.coupled === trailer)
  return (
    <>
      {!coupled && <p className="garage__note garage__note--warn">{t('garage.trailer.uncoupled')}</p>}
      {layoutsOf(trailerModelOf(trailer)).length > 1 && (
        <Fold id="trailerFitout" open={open} onToggle={onToggle} summary={fit.layout ? t(`fitout.${trailerModelOf(trailer)}.${fit.layout}.name` as MessageKey) : undefined}>
          <LayoutCards host={trailer} value={fit.layout} onPick={(layout) => fitTrailer({ layout })} />
        </Fold>
      )}
 {layoutsOf(trailerModelOf(trailer)).length > 1 && (
        <Fold id="trailerFurniture" open={open} onToggle={onToggle} summary={<Dot color={fit.furnitureColor} />}>
          <ColorChoice label={t('garage.section.furniture')} value={fit.furnitureColor} palette={FURNITURE_PALETTE} factory={FACTORY_FURNITURE} onChange={(furnitureColor) => fitTrailer({ furnitureColor })} />
        </Fold>
      )}
      <Fold id="trailerTail" open={open} onToggle={onToggle} summary={<Dot color={fit.tailColor} />}>
        <ColorChoice label={t('garage.section.tail')} value={fit.tailColor} palette={TAIL_PALETTE} factory={FACTORY_TAIL} onChange={(tailColor) => fitTrailer({ tailColor })} />
      </Fold>
    </>
  )
}
