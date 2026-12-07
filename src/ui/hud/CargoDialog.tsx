import { useEffect, useState, type PointerEvent } from 'react'
import { GOOD_IDS, GOODS, type GoodId } from '@/game/cargo'
import { bedLoadable } from '@/game/trailer'
import { useNames } from '@/ui/useNames'
import { useT, type MessageKey } from '@/i18n'
import { closeCargo, transferCargo, useCargoStore, vehicleCargo } from '@/state/cargoStore'
import { trailerCargo, useTrailerStore } from '@/state/trailerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import './CargoDialog.css'
import { trailerSpecs } from '@/state/liveSpecs'

type Tab = 'vehicle' | 'site'
/** Where goods go and come from: the vehicle and its trailer are two separate holds. */
type Container = 'vehicle' | 'trailer'

/** Keeps the keys for driving: a clicked button must not take the focus. */
const noFocus = (e: PointerEvent): void => e.preventDefault()

/**
 * Cargo window of the pad in reach, center screen: the vehicle's load and the site's goods, each a
 * tab listing goods with their actions. With a trailer coupled, the player picks which hold the
 * goods go into and come out of: the vehicle's or the trailer's. The game keeps running; E, Escape or driving off closes it.
 */
export const CargoDialog = () => {
  const t = useT()
  const names = useNames()
  const zone = useCargoStore((s) => s.zone)
  // Re-reads the hold and the site after every transfer.
  useCargoStore((s) => s.revision)
  const active = useVehicleStore((s) => s.active)
  const [tab, setTab] = useState<Tab>('site')
  const coupled = useTrailerStore((s) => s.coupled)
  const [container, setContainer] = useState<Container>('vehicle')

  useEffect(() => {
    if (!zone) return
    setTab(zone.site.spec.supplies.length > 0 ? 'site' : 'vehicle')
    // A vehicle without a bay (a tractor), or whose bed holds a gooseneck, loads its trailer.
    const towing = useTrailerStore.getState().coupled
    const bedFree = bedLoadable(towing ? trailerSpecs[towing].coupler.kind : undefined)
    setContainer(vehicleCargo[useVehicleStore.getState().active].bay && bedFree ? 'vehicle' : 'trailer')
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') closeCargo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zone])

  if (!zone) return null
  const site = zone.site
  const trailerHold = coupled && trailerCargo[coupled].bay ? trailerCargo[coupled] : null
  const inTrailer = container === 'trailer' && trailerHold !== null
  const hold = inTrailer ? trailerHold : vehicleCargo[active]
  const bay = hold.bay
  // A gooseneck trailer's ball takes the bed: goods may come out, none go in.
  const bedLocked = !inTrailer && !bedLoadable(coupled ? trailerSpecs[coupled].coupler.kind : undefined)
  const name = (id: GoodId) => t(`cargo.good.${id}`)
  const unit = (id: GoodId) => t('cargo.dialog.unit', { mass: GOODS[id].mass, volume: Math.round(GOODS[id].volume * 1000) })
  const move = (id: GoodId, n: number) => () => transferCargo(hold, id, n)
  const button = (label: string, onClick: () => void, disabled = false, title?: string, extra = '') => (
    <button className={`cargo-dialog__action ${extra}`} disabled={disabled} onPointerDown={noFocus} onClick={onClick} title={title} aria-label={title}>
      {label}
    </button>
  )
  const badge = (n: number) => <span className={`cargo-dialog__badge ${n === 0 ? 'is-zero' : ''}`}>{n}</span>
  const onBoard = GOOD_IDS.filter((id) => hold.counts[id] > 0)
  const units = onBoard.reduce((n, id) => n + hold.counts[id], 0)

  return (
    <div className="cargo-dialog" role="dialog" aria-label={t(`station.${site.id}` as MessageKey)}>
      <div className="cargo-dialog__header">
        <strong>{t(`station.${site.id}` as MessageKey)}</strong>
        <button className="cargo-dialog__close" onPointerDown={noFocus} onClick={closeCargo} aria-label={t('cargo.dialog.close')}>
          ✕
        </button>
      </div>
      {trailerHold && (
        <div className="cargo-dialog__containers" role="radiogroup" aria-label={t('cargo.dialog.container')}>
          <span>{t('cargo.dialog.container')}</span>
          {(['vehicle', 'trailer'] as const).map((id) => (
            <button
              key={id}
              role="radio"
              aria-checked={(id === 'trailer') === inTrailer}
              className={`cargo-dialog__container ${(id === 'trailer') === inTrailer ? 'is-active' : ''}`}
              disabled={id === 'vehicle' && !vehicleCargo[active].bay}
              onPointerDown={noFocus}
              onClick={() => setContainer(id)}
            >
              {id === 'vehicle' ? t('cargo.dialog.vehicle') : names.trailer(coupled!)}
            </button>
          ))}
        </div>
      )}
      <div className="cargo-dialog__tabs" role="tablist">
        {(['vehicle', 'site'] as const).map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`cargo-dialog__tab ${tab === id ? 'is-active' : ''}`} onPointerDown={noFocus} onClick={() => setTab(id)}>
            {id === 'vehicle' ? (
              <>
                {inTrailer ? names.trailer(coupled!) : t('cargo.dialog.vehicle')} {units > 0 && badge(units)}
              </>
            ) : (
              t('cargo.dialog.site')
            )}
          </button>
        ))}
      </div>
      <ul className="cargo-dialog__list">
        {bedLocked && <li className="cargo-dialog__note">{t('cargo.dialog.bedLocked')}</li>}
        {tab === 'vehicle' && onBoard.length === 0 && <li className="cargo-dialog__empty">{t('cargo.dialog.vehicleEmpty')}</li>}
        {tab === 'site' && site.spec.supplies.length === 0 && <li className="cargo-dialog__empty">{t('cargo.dialog.siteEmpty')}</li>}
        {(tab === 'vehicle' ? onBoard : site.spec.supplies).map((id) => {
          const count = hold.counts[id]
          const room = hold.room(id)
          const canUnload = count > 0 && site.takes(id)
          const canLoad = site.supplies(id) && room > 0 && !bedLocked
          const note = tab === 'vehicle' ? (site.takes(id) ? null : t('cargo.dialog.notTaken')) : unit(id)
          return (
            <li key={id} className="cargo-dialog__row">
              <span className="cargo-dialog__swatch" style={{ background: GOODS[id].color }} />
              <span className="cargo-dialog__name">
                {name(id)} {note && <span className="cargo-dialog__count">{note}</span>}
              </span>
              {/* A basket: take one out, how many are on board, put one in; then all out, or fill up. */}
              <span className="cargo-dialog__stepper">
                {button('−', move(id, -1), !canUnload, t('cargo.dialog.unload'), 'cargo-dialog__cell')}
                <span className="cargo-dialog__cell cargo-dialog__qty">{count}</span>
                {button('+', move(id, 1), !canLoad, room === 0 && site.supplies(id) ? t('cargo.dialog.full') : t('cargo.dialog.load'), 'cargo-dialog__cell')}
              </span>
              {tab === 'vehicle'
                ? button(t('cargo.dialog.unloadAll'), move(id, -count), !canUnload, undefined, 'cargo-dialog__bulk')
                : button(t('cargo.dialog.loadAll'), move(id, room), !canLoad, undefined, 'cargo-dialog__bulk')}
            </li>
          )
        })}
        {tab === 'site' && site.spec.accepts.length > 0 && (
          <li className="cargo-dialog__accepts">
            {t('cargo.dialog.accepts', { list: site.spec.accepts.map(name).join(', ') })}
            <br />
            {t('cargo.dialog.delivered', { n: site.totalDelivered() })}
          </li>
        )}
      </ul>
      {bay && (
        <div className="cargo-dialog__footer">
          <span>
            {t('cargo.mass')} {Math.round(hold.mass)} / {bay.maxMass} kg
          </span>
          <span>
            {t('cargo.volume')} {hold.volume.toFixed(2)} / {bay.maxVolume} m³
          </span>
        </div>
      )}
    </div>
  )
}
