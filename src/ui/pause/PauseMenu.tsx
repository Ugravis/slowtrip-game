import { ArrowLeft, ChartColumn, Check, DraftingCompass, Languages, LogOut, Pause, Play, RotateCcw, Settings, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BLUEPRINTS_PATH, HOME_PATH } from '@/app/routes'
import { LANGS, useLangStore, useT } from '@/i18n'
import { closePause, escapeMayPause, openPause, usePauseStore } from '@/state/pauseStore'
import { restartGame } from '@/state/restart'
import { FLAGS } from '@/ui/welcome/WelcomePopup'
import { StatsView } from './StatsView'
import './PauseMenu.css'

type View = 'main' | 'settings' | 'stats' | 'restart' | 'quit'

/** A row's icon, pinned to its left edge: the label stays centered on the row. */
const RowIcon = ({ icon: Icon }: { icon: LucideIcon }) => <Icon className="pause__icon" size={18} aria-hidden />

interface PauseMenuProps {
  touch: boolean
  /** Touch: the corner button that opens the menu (no Escape key there). */
  button: boolean
}

/**
 * Pause menu: Escape opens it once nothing else wants the key (see `escapeMayPause`: the first Escape
 * leaves aim mode, the second pauses), the corner button on touch. The game stays frozen under it.
 */
export const PauseMenu = ({ touch, button }: PauseMenuProps) => {
  const open = usePauseStore((s) => s.open)
  const t = useT()
  useEffect(() => {
    // Capture phase: decided before Escape's other uses act (a dialog it closes would look closed already).
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || e.repeat || usePauseStore.getState().open || !escapeMayPause()) return
      // Marked as used: the menu mounts during this very event, its own Escape listener must not close it.
      e.preventDefault()
      openPause()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  if (open) return <PauseDialog touch={touch} />
  if (!button) return null
  return (
    <button type="button" className="pause-btn" aria-label={t('pause.open')} title={t('pause.open')} onClick={openPause}>
      <Pause size={20} />
    </button>
  )
}

const PauseDialog = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)
  const [view, setView] = useState<View>('main')
  // Resume takes the mouse back on desktop (a click: the gesture the browser asks for).
  const resume = (): void => closePause(!touch)

  // Escape steps back: from a sub view to the menu, from the menu to the game (the cursor stays free).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || e.repeat || e.defaultPrevented) return
      if (view === 'main') closePause(false)
      else setView('main')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  return (
    <div className="pause" role="dialog" aria-modal="true" aria-label={t('pause.title')}>
      <div className="pause__card">
        <h1>{view === 'settings' ? t('pause.settings') : view === 'stats' ? t('pause.stats') : t('pause.title')}</h1>
        {view === 'main' && (
          <div className="pause__list">
            <button type="button" className="pause__primary" onClick={resume}>
              <RowIcon icon={Play} />
              {t('pause.resume')}
            </button>
            <button type="button" onClick={() => setView('settings')}>
              <RowIcon icon={Settings} />
              {t('pause.settings')}
            </button>
            <button type="button" onClick={() => setView('stats')}>
              <RowIcon icon={ChartColumn} />
              {t('pause.stats')}
            </button>
            <button type="button" onClick={() => setView('restart')}>
              <RowIcon icon={RotateCcw} />
              {t('pause.restart')}
            </button>
            <a className="pause__link" href={BLUEPRINTS_PATH} target="_blank" rel="noopener">
              <RowIcon icon={DraftingCompass} />
              {t('pause.blueprints')}
            </a>
            <button type="button" onClick={() => setView('quit')}>
              <RowIcon icon={LogOut} />
              {t('pause.quit')}
            </button>
          </div>
        )}
        {view === 'settings' && (
          <div className="pause__list">
            <div className="pause__row">
              <span className="pause__label">
                <Languages size={18} aria-hidden />
                {t('pause.language')}
              </span>
              <div className="pause__lang" role="group" aria-label={t('pause.language')}>
                {LANGS.map((l) => (
                  <button key={l} type="button" className={l === lang ? 'is-on' : ''} aria-pressed={l === lang} aria-label={l.toUpperCase()} title={l.toUpperCase()} onClick={() => setLang(l)}>
                    {FLAGS[l]}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => setView('main')}>
              <RowIcon icon={ArrowLeft} />
              {t('pause.back')}
            </button>
          </div>
        )}
        {view === 'stats' && (
          <div className="pause__list">
            <StatsView />
            <button type="button" onClick={() => setView('main')}>
              <RowIcon icon={ArrowLeft} />
              {t('pause.back')}
            </button>
          </div>
        )}
        {(view === 'restart' || view === 'quit') && (
          <div className="pause__list">
            <p className="pause__question">{t(view === 'restart' ? 'pause.confirmRestart' : 'pause.confirmQuit')}</p>
            <button
              type="button"
              className="pause__danger"
              onClick={() => {
                if (view === 'quit') return window.location.assign(HOME_PATH)
                restartGame()
                resume()
              }}
            >
              <RowIcon icon={Check} />
              {t('pause.confirm')}
            </button>
            <button type="button" onClick={() => setView('main')}>
              <RowIcon icon={X} />
              {t('pause.cancel')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
