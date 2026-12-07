import { useEffect, useState } from 'react'
import { sameFit, sameTrailerFit } from '@/game/garage'
import { inputManager } from '@/game/input'
import { useT } from '@/i18n'
import { FACTORY_FITS, FACTORY_TRAILER_FITS, useFitStore } from '@/state/fitStore'
import { closeGarage, focusGarage, resetGarage } from '@/state/garageActions'
import { useGarageStore, type GarageTab } from '@/state/garageStore'
import { GarageKpis } from './GarageKpis'
import { SECTION_FOCUS, TrailerOptions, VehicleOptions, trailerSections, vehicleSections, type GarageSection } from './GarageOptions'
import { GarageService } from './GarageService'
import { GarageTrip } from './GarageTrip'
import { GarageViewer } from './GarageViewer'
import './Garage.css'
import { modelOf } from '@/game/vehicle'
import { trailerModelOf } from '@/game/trailer'
import { useNames } from '@/ui/useNames'

type Confirm = 'leave' | 'reset' | null

const LAMP_SECTIONS: ReadonlySet<GarageSection> = new Set(['head', 'tail', 'trailerTail'])

/**
 * Garage window, full screen over the paused game: the vehicle in its own showroom on the left, its
 * key figures above it and the services under it; the customization on the right (folds, the camera
 * framing the one unfolded). Back (or Escape) leaves, asking first if a change is unsaved; Save keeps
 * the changes; Reset puts the factory setup back, asking first. Loaded only when opened.
 */
const GarageWindow = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const names = useNames()
  const { phase, vehicle, trailer, snapshot, tab } = useGarageStore()
  const fits = useFitStore()
  const [open, setOpen] = useState<ReadonlySet<GarageSection>>(new Set())
  const [confirm, setConfirm] = useState<Confirm>(null)

  const dirty =
    vehicle !== null &&
    snapshot !== null &&
    (!sameFit(fits.vehicles[vehicle], snapshot.vehicle) || (trailer !== null && snapshot.trailer !== null && !sameTrailerFit(fits.trailers[trailer], snapshot.trailer)))
  const factory = vehicle !== null && sameFit(fits.vehicles[vehicle], FACTORY_FITS[modelOf(vehicle)]) && (trailer === null || sameTrailerFit(fits.trailers[trailer], FACTORY_TRAILER_FITS[trailerModelOf(trailer)]))

  const leave = (save: boolean) => {
    setConfirm(null)
    closeGarage(save)
    // Straight back to aiming (desktop): the click that closed it lets the scene take the mouse; after
    // Escape (no click) the game's soft lock stands in until the browser allows it.
    if (!touch) inputManager.lockPointer?.()
  }
  const back = () => (dirty ? setConfirm('leave') : leave(false))

  // The showroom lights the lamps while a lamp option is unfolded.
  useEffect(() => {
    useGarageStore.setState({ lit: [...open].some((s) => LAMP_SECTIONS.has(s)) })
  }, [open])

  // Escape acts as Back; with a question up, it dismisses the question.
  useEffect(() => {
    if (phase !== 'open') return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.preventDefault()
      if (confirm) setConfirm(null)
      else back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!vehicle) return null
  const onTrailer = tab === 'trailer' && trailer !== null
  const sections = onTrailer ? trailerSections(trailer) : vehicleSections(vehicle)
  const allOpen = sections.every((s) => open.has(s))

  const toggle = (id: GarageSection) => {
    // One section at a time: unfolding one folds the others (all stay open after Unfold all, until then).
    const next = new Set<GarageSection>(open.has(id) ? [...open].filter((s) => s !== id) : [id])
    setOpen(next)
    // The camera frames the part unfolded; folded back, the whole body.
    focusGarage(next.has(id) ? SECTION_FOCUS[id] : 'overview')
  }
  const toggleAll = () => {
    setOpen(allOpen ? new Set() : new Set(sections))
    focusGarage('overview')
  }
  const pickTab = (next: GarageTab) => {
    setOpen(new Set())
    focusGarage('overview', next)
  }

  return (
    <div className={`garage ${phase === 'closing' ? 'is-closing' : ''} ${touch ? 'is-touch' : ''}`} role="dialog" aria-modal aria-label={t('garage.title')}>
      <header className="garage__top">
        <h2>{t('garage.title')}</h2>
        <span className="garage__name">{names.vehicle(vehicle)}</span>
        <GarageTrip key={vehicle} vehicle={vehicle} />
        {trailer && (
          <div className="garage__tabs" role="tablist">
            {(['vehicle', 'trailer'] as const).map((id) => (
              <button key={id} role="tab" aria-selected={tab === id} className={`garage__tab ${tab === id ? 'is-on' : ''}`} onClick={() => pickTab(id)}>
                {id === 'trailer' ? names.trailer(trailer) : t('garage.tab.vehicle')}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="garage__body">
        <section className="garage__stage">
          <GarageKpis vehicle={vehicle} trailer={onTrailer ? trailer : null} />
          <GarageViewer vehicle={vehicle} trailer={onTrailer ? trailer : null} />
          <GarageService vehicle={vehicle} />
        </section>
        <aside className="garage__panel">
          <div className="garage__panel-bar">
            <span>{t('garage.customize')}</span>
            <button className="garage__link" onClick={toggleAll}>
              {t(allOpen ? 'garage.foldAll' : 'garage.unfoldAll')}
            </button>
          </div>
          <div className="garage__options">
            {onTrailer ? <TrailerOptions trailer={trailer} open={open} onToggle={toggle} /> : <VehicleOptions vehicle={vehicle} open={open} onToggle={toggle} />}
          </div>
          <footer className="garage__footer">
            <button className="garage__button" onClick={back}>
              {t('garage.back')}
            </button>
            <button className="garage__button" disabled={factory} onClick={() => setConfirm('reset')}>
              {t('garage.reset')}
            </button>
            <button className="garage__button garage__button--primary" onClick={() => leave(true)}>
              {t('garage.save')}
            </button>
          </footer>
        </aside>
      </div>
      {confirm && (
        <div className="garage__confirm-backdrop">
          <div className="garage__confirm" role="alertdialog" aria-labelledby="garage-confirm-title">
            <h3 id="garage-confirm-title">{t(confirm === 'leave' ? 'garage.confirm.leaveTitle' : 'garage.confirm.resetTitle')}</h3>
            <p>{t(confirm === 'leave' ? 'garage.confirm.leaveText' : 'garage.confirm.resetText')}</p>
            <div className="garage__confirm-actions">
              <button className="garage__button" autoFocus onClick={() => setConfirm(null)}>
                {t('garage.confirm.cancel')}
              </button>
              <button
                className="garage__button garage__button--danger"
                onClick={() => {
                  if (confirm === 'leave') return leave(false)
                  resetGarage()
                  setConfirm(null)
                }}
              >
                {t(confirm === 'leave' ? 'garage.confirm.leave' : 'garage.confirm.reset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default GarageWindow
