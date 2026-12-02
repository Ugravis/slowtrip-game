import type { PointerEvent } from 'react'
import { TRAILERS } from '@/game/trailer'
import { VEHICLES } from '@/game/vehicle'
import { useT } from '@/i18n'
import { useCargoStore } from '@/state/cargoStore'
import { coupleOffered, trailerCargo, uncoupleActive, useTrailerStore } from '@/state/trailerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { HoldReadout } from './CargoPanel'
import { formatWeight } from './VehicleHud'
import { HudPanel } from './HudPanel'

/** Keeps the keys for driving: a clicked button must not take the focus. */
const noFocus = (e: PointerEvent): void => e.preventDefault()

/**
 * Trailer of the active vehicle: its hitch, then the coupled trailer and its load, with the button
 * to uncouple it (greyed out until the vehicle stands still); or, uncoupled, the button to couple the
 * trailer whose coupler is in the hitch's reach. Renders on coupling and load changes only.
 */
export const TrailerPanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const active = useVehicleStore((s) => s.active)
  const offer = useTrailerStore((s) => s.offer)
  const coupled = useTrailerStore((s) => s.coupled)
  const stopped = useTrailerStore((s) => s.stopped)
  // Re-reads the trailer's hold when a load or delivery bumps it.
  useCargoStore((s) => s.revision)
  const hitch = VEHICLES[active].spec.hitch
  const hold = coupled ? trailerCargo[coupled] : null
  const action = `trailer__action ${touch ? 'is-touch' : ''}`

  return (
    <HudPanel title={t('trailer.title')} className="trailer" startCollapsed={!hitch} badge={coupled ? '1' : undefined}>
      <div className="gearbox__readout gearbox__readout--small">
        <span>{t('trailer.hitch')}</span>
        <span>{hitch ? t(`trailer.hitch.${hitch.kind}`) : t('trailer.noHitch')}</span>
      </div>
      {hitch && coupled && hold && (
        <>
          <div className="gearbox__readout trailer__name">
            <span>{t(`trailer.${coupled}`)}</span>
            <span title={t('trailer.weight')}>{formatWeight(TRAILERS[coupled].spec.mass + hold.mass)}</span>
          </div>
          {TRAILERS[coupled].spec.liquid !== undefined && (
            <div className="gearbox__readout gearbox__readout--small">
              <span>{t('trailer.tankFull')}</span>
              <span>{formatWeight(TRAILERS[coupled].spec.liquid)}</span>
            </div>
          )}
          {hold.bay ? <HoldReadout hold={hold} /> : <div className="gearbox__readout gearbox__readout--small">{t('trailer.noStorage')}</div>}
          <button className={action} disabled={!stopped} title={stopped ? undefined : t('trailer.stopFirst')} onPointerDown={noFocus} onClick={() => uncoupleActive(active)}>
            {t('trailer.uncouple')}
          </button>
        </>
      )}
      {hitch && !coupled && (
        <>
          <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.none')}</div>
          {offer ? (
            <button className={`${action} is-offer`} onPointerDown={noFocus} onClick={() => coupleOffered(active)}>
              {t('trailer.couple', { trailer: t(`trailer.${offer}`) })}
            </button>
          ) : (
            <div className="gearbox__readout gearbox__readout--small trailer__hint">{t('trailer.approach')}</div>
          )}
        </>
      )}
    </HudPanel>
  )
}
