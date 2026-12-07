import type { PointerEvent } from 'react'
import { fittedHitches, useFitStore } from '@/state/fitStore'
import { useNames } from '@/ui/useNames'
import { useT } from '@/i18n'
import { useCargoStore, vehicleCargo } from '@/state/cargoStore'
import {
  coupleOffered,
  isTrailerId,
  lowerRamps,
  raiseRamps,
  strapCoupled,
  trailerCargo,
  trailerLoad,
  trailers,
  uncoupleActive,
  unstrapCoupled,
  useTrailerStore,
} from '@/state/trailerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { HoldReadout } from './CargoPanel'
import { formatWeight } from './VehicleHud'
import { HudPanel } from './HudPanel'
import { trailerSpecs } from '@/state/liveSpecs'

/** Keeps the keys for driving: a clicked button must not take the focus. */
const noFocus = (e: PointerEvent): void => e.preventDefault()

/**
 * Trailer of the active vehicle: its hitch, then the coupled trailer and its load, with the button
 * to uncouple it (greyed out until the vehicle stands still); or, uncoupled, the button to couple the
 * trailer whose coupler is in the hitch's reach. Renders on coupling and load changes only.
 */
export const TrailerPanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const names = useNames()
  const active = useVehicleStore((s) => s.active)
  const offer = useTrailerStore((s) => s.offer)
  const coupled = useTrailerStore((s) => s.coupled)
  const stopped = useTrailerStore((s) => s.stopped)
  const ramps = useTrailerStore((s) => s.ramps)
  const onDeck = useTrailerStore((s) => s.onDeck)
  const strapped = useTrailerStore((s) => s.strapped)
  const carriedOn = useTrailerStore((s) => s.carriedOn)
  // Re-reads the trailer's hold when a load or delivery bumps it.
  useCargoStore((s) => s.revision)
  useFitStore((s) => s.vehicles[active])
  const { hitch: rear, gooseneck } = fittedHitches[active]
  const hitch = rear ?? gooseneck
  const hold = coupled ? trailerCargo[coupled] : null
  const action = `trailer__action ${touch ? 'is-touch' : ''}`
  const carrier = coupled ? trailerSpecs[coupled].carrier : undefined
  const load = coupled ? trailerLoad(coupled) : 0
  // Ramps sent down (or on their way): the button raises them, blinking while the train rolls with them dragging.
  const rampsOut = ramps === 'down' || ramps === 'lowering'

  return (
    <HudPanel title={t('trailer.title')} className="trailer" startCollapsed={!hitch} badge={coupled ? '1' : undefined}>
      <div className="gearbox__readout gearbox__readout--small">
        <span>{t('trailer.hitch')}</span>
        <span>{hitch ? [rear, gooseneck].flatMap((h) => (h ? [t(`trailer.hitch.${h.kind}`)] : [])).join(' + ') : t('trailer.noHitch')}</span>
      </div>
      {carriedOn && (
        <>
          <div className="gearbox__readout trailer__name">{t('trailer.strappedOn', { trailer: names.trailer(carriedOn) })}</div>
          <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.strappedHint')}</div>
        </>
      )}
      {hitch && coupled && hold && (
        <>
          <div className="gearbox__readout trailer__name">
            <span>{names.trailer(coupled)}</span>
            <span title={t('trailer.weight')}>{formatWeight(trailerSpecs[coupled].mass + load)}</span>
          </div>
          {trailerSpecs[coupled].liquid !== undefined && (
            <div className="gearbox__readout gearbox__readout--small">
              <span>{t('trailer.tankFull')}</span>
              <span>{formatWeight(trailerSpecs[coupled].liquid)}</span>
            </div>
          )}
          {carrier ? (
            <>
              {trailers[coupled]?.strapped.map((v) => (
                <div key={v.id} className="gearbox__readout gearbox__readout--small">
                  <span>
                    {t('trailer.strapped')} · {isTrailerId(v.id) ? names.trailer(v.id) : names.vehicle(v.id)}
                  </span>
                  <span>{formatWeight(v.mass)}</span>
                </div>
              ))}
              <div className={`gearbox__readout gearbox__readout--small ${load > carrier.capacity ? 'trailer__overload' : ''}`}>
                {load > carrier.capacity ? (
                  <span>{t('trailer.overload', { load: formatWeight(load), capacity: formatWeight(carrier.capacity) })}</span>
                ) : (
                  <>
                    <span>{t('trailer.capacity')}</span>
                    <span>
                      {formatWeight(load)} / {formatWeight(carrier.capacity)}
                    </span>
                  </>
                )}
              </div>
              {rampsOut ? (
                <button
                  className={`${action} ${stopped ? '' : 'is-alert'}`}
                  title={stopped ? undefined : t('trailer.rampsDragging')}
                  onPointerDown={noFocus}
                  onClick={() => raiseRamps(active)}
                >
                  {t('trailer.rampsRaise')}
                </button>
              ) : (
                <button className={action} disabled={!stopped} title={stopped ? undefined : t('trailer.stopFirst')} onPointerDown={noFocus} onClick={() => lowerRamps(active)}>
                  {t('trailer.rampsLower')}
                </button>
              )}
              {/* Strap what stands on the deck; once all of it is strapped, the same button releases it. */}
              {onDeck === 0 && strapped > 0 ? (
                <button className={action} onPointerDown={noFocus} onClick={() => unstrapCoupled(active)}>
                  {t('trailer.unstrap')}
                </button>
              ) : (
                <button
                  className={action}
                  disabled={onDeck === 0 || !stopped}
                  title={onDeck === 0 ? t('trailer.strapNone') : stopped ? undefined : t('trailer.stopFirst')}
                  onPointerDown={noFocus}
                  onClick={() => strapCoupled(active)}
                >
                  {t('trailer.strap')}
                </button>
              )}
            </>
          ) : hold.bay ? (
            <HoldReadout hold={hold} />
          ) : (
            <div className="gearbox__readout gearbox__readout--small">{t('trailer.noStorage')}</div>
          )}
          <button className={action} disabled={!stopped} title={stopped ? undefined : t('trailer.stopFirst')} onPointerDown={noFocus} onClick={() => uncoupleActive(active)}>
            {t('trailer.uncouple')}
          </button>
        </>
      )}
      {hitch && !coupled && !carriedOn && (
        <>
          <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.none')}</div>
          {offer ? (
            <button className={`${action} is-offer`} onPointerDown={noFocus} onClick={() => coupleOffered(active)}>
              {t('trailer.couple', { trailer: names.trailer(offer) })}
            </button>
          ) : (
            <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.approach')}</div>
          )}
          {gooseneck && !vehicleCargo[active].empty && <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.bedLoaded')}</div>}
        </>
      )}
    </HudPanel>
  )
}
