import type { ReactNode } from 'react'
import type { GarageFocus } from '@/game/camera/garageCamera'
import { FACTORY_FURNITURE, FACTORY_HEAD, FACTORY_TAIL, FURNITURE_PALETTE, HEAD_PALETTE, HITCH_OPTIONS, TAIL_PALETTE } from '@/game/garage'
import { layoutsOf } from '@/game/interior'
import type { HitchKind, TrailerId } from '@/game/trailer'
import type { VehicleId } from '@/game/vehicle'
import { useT, type MessageKey } from '@/i18n'
import { useFitStore } from '@/state/fitStore'
import { fitTrailer, fitVehicle } from '@/state/garageActions'
import { useTrailerStore } from '@/state/trailerStore'
import { ColorChoice } from './ColorChoice'
import { LayoutCards } from './LayoutCards'

export type GarageSection = 'hitch' | 'head' | 'tail' | 'fitout' | 'furniture' | 'trailerFitout' | 'trailerFurniture' | 'trailerTail'

/** The sections of a tab: the fit-out one only where the body has layouts to choose from. */
export const vehicleSections = (vehicle: VehicleId): readonly GarageSection[] => [...(layoutsOf(vehicle).length > 1 ? (['fitout', 'furniture'] as const) : []), 'hitch', 'head', 'tail']
export const trailerSections = (trailer: TrailerId): readonly GarageSection[] => [...(layoutsOf(trailer).length > 1 ? (['trailerFitout', 'trailerFurniture'] as const) : []), 'trailerTail']

/** What the camera frames while a section is unfolded. */
export const SECTION_FOCUS: Record<GarageSection, GarageFocus> = { hitch: 'hitch', head: 'head', tail: 'tail', fitout: 'fitout', furniture: 'fitout', trailerFitout: 'fitout', trailerFurniture: 'fitout', trailerTail: 'tail' }

const TITLES: Record<GarageSection, MessageKey> = {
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
}

/** One option, folded to its title or unfolded to its choices; the body slides open and shut. */
const Fold = ({ id, open, onToggle, children, summary }: FoldProps) => {
  const t = useT()
  const unfolded = open.has(id)
  return (
    <section className={`garage__fold ${unfolded ? 'is-open' : ''}`}>
      <button className="garage__fold-head" aria-expanded={unfolded} onClick={() => onToggle(id)}>
        <span>{t(TITLES[id])}</span>
        <span className="garage__fold-summary">{summary}</span>
        <span className="garage__chevron" aria-hidden>
          ›
        </span>
      </button>
      <div className="garage__fold-body" inert={!unfolded}>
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

interface Props {
  open: ReadonlySet<GarageSection>
  onToggle: (id: GarageSection) => void
}

/** The vehicle's customization: its hitches (rear, gooseneck), its lamps. */
export const VehicleOptions = ({ vehicle, open, onToggle }: Props & { vehicle: VehicleId }) => {
  const t = useT()
  const fit = useFitStore((s) => s.vehicles[vehicle])
  const coupled = useTrailerStore((s) => s.coupled)
  const options = HITCH_OPTIONS[vehicle]
  const rearName = (kind: HitchKind | null) => (kind ? t(`trailer.hitch.${kind}` as MessageKey) : t('garage.hitch.none'))
  const gooseName = (on: boolean) => (on ? t('garage.hitch.gooseneckBall') : t('garage.hitch.none'))
  const fold = { open, onToggle }
  const summary = [...(fit.hitch ? [rearName(fit.hitch)] : []), ...(fit.gooseneck ? [t('trailer.hitch.gooseneck')] : [])].join(' + ') || t('garage.hitch.none')
  const layoutName = (id: string | null) => t(`fitout.${vehicle}.${id}.name` as MessageKey)
  return (
    <>
      {layoutsOf(vehicle).length > 1 && (
        <Fold id="fitout" {...fold} summary={fit.layout ? layoutName(fit.layout) : undefined}>
          <LayoutCards host={vehicle} value={fit.layout} onPick={(layout) => fitVehicle({ layout })} />
        </Fold>
      )}
      {layoutsOf(vehicle).length > 1 && (
        <Fold id="furniture" {...fold} summary={<Dot color={fit.furnitureColor} />}>
          <ColorChoice label={t('garage.section.furniture')} value={fit.furnitureColor} palette={FURNITURE_PALETTE} factory={FACTORY_FURNITURE} onChange={(furnitureColor) => fitVehicle({ furnitureColor })} />
        </Fold>
      )}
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
      </Fold>
      <Fold id="tail" {...fold} summary={<Dot color={fit.tailColor} />}>
        <ColorChoice label={t('garage.section.tail')} value={fit.tailColor} palette={TAIL_PALETTE} factory={FACTORY_TAIL} onChange={(tailColor) => fitVehicle({ tailColor })} />
      </Fold>
    </>
  )
}

/** The trailer's customization: its tail lamps; a note once the hitch change uncoupled it. */
export const TrailerOptions = ({ trailer, open, onToggle }: Props & { trailer: TrailerId }) => {
  const t = useT()
  const fit = useFitStore((s) => s.trailers[trailer])
  const coupled = useTrailerStore((s) => s.coupled === trailer)
  return (
    <>
      {!coupled && <p className="garage__note garage__note--warn">{t('garage.trailer.uncoupled')}</p>}
      {layoutsOf(trailer).length > 1 && (
        <Fold id="trailerFitout" open={open} onToggle={onToggle} summary={fit.layout ? t(`fitout.${trailer}.${fit.layout}.name` as MessageKey) : undefined}>
          <LayoutCards host={trailer} value={fit.layout} onPick={(layout) => fitTrailer({ layout })} />
        </Fold>
      )}
 {layoutsOf(trailer).length > 1 && (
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
