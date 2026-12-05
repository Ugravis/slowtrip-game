import { useEffect, useRef, useState } from 'react'
import { LANGS, useLangStore, useT, type Lang, type MessageKey } from '@/i18n'
import { loadHideWelcome, saveHideWelcome } from '@/state/welcomeStorage'
import './WelcomePopup.css'

const FEATURES: MessageKey[] = [
  'welcome.feature.fleet',
  'welcome.feature.physics',
  'welcome.feature.jobs',
  'welcome.feature.onFoot',
  'welcome.feature.maps',
  'welcome.feature.blueprints',
  'welcome.feature.hud',
]

export const FLAGS: Record<Lang, string> = { fr: '🇫🇷', en: '🇬🇧' }

/** A key cap: plain text, or a message key for the ones that change with the language. */
type Cap = string | { key: MessageKey }
const SHIFT: Cap = { key: 'welcome.cap.shift' }

type Key = { caps: Cap[][]; label: MessageKey }

/** Keyboard controls by category: groups of caps (alternatives separated by a slash), then what they do. The first category is highlighted. */
const CATEGORIES: { title: MessageKey; keys: Key[] }[] = [
  {
    title: 'welcome.cat.important',
    keys: [{ caps: [['X']], label: 'welcome.key.quick' }],
  },
  {
    title: 'welcome.cat.move',
    keys: [
      { caps: [['Z', 'Q', 'S', 'D']], label: 'welcome.key.drive' },
      { caps: [[{ key: 'welcome.cap.click' }]], label: 'welcome.key.look' },
      { caps: [[{ key: 'welcome.cap.wheel' }]], label: 'welcome.key.zoom' },
      { caps: [['V']], label: 'welcome.key.view' },
      { caps: [['F']], label: 'welcome.key.fly' },
      { caps: [['Esc']], label: 'welcome.key.free' },
    ],
  },
  {
    title: 'welcome.cat.vehicle',
    keys: [
      { caps: [['E'], ['C']], label: 'welcome.key.interact' },
      { caps: [['I']], label: 'welcome.key.ignition' },
      { caps: [['P']], label: 'welcome.key.handbrake' },
      { caps: [['L']], label: 'welcome.key.lights' },
      { caps: [['R']], label: 'welcome.key.upright' },
      { caps: [['Tab'], [SHIFT, 'Tab']], label: 'welcome.key.switch' },
    ],
  },
  {
    title: 'welcome.cat.tools',
    keys: [
      { caps: [['E']], label: 'welcome.key.use' },
      { caps: [['T']], label: 'welcome.key.winch' },
      { caps: [['Y'], ['H']], label: 'welcome.key.winchDrum' },
      { caps: [[SHIFT, 'T']], label: 'welcome.key.winchSwitch' },
    ],
  },
]

/**
 * What the prototype offers, shown on every page load unless the player ticked "don't show again";
 * closed only with its button.
 */
export const WelcomePopup = ({ touch, onClose }: { touch: boolean; onClose: () => void }) => {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)
  const start = useRef<HTMLButtonElement>(null)
  const [hide, setHide] = useState(loadHideWelcome)

  useEffect(() => {
    start.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className="welcome">
      <div className="welcome__card" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        <header className="welcome__header">
          <div>
            <h1 id="welcome-title">
              {t('welcome.title')} <span className="welcome__version">{__APP_VERSION__}</span>
            </h1>
            <p className="welcome__subtitle">{t('welcome.subtitle')}</p>
          </div>
          <div className="welcome__lang" role="group" aria-label={t('welcome.language')}>
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                className={l === lang ? 'is-on' : ''}
                aria-pressed={l === lang}
                aria-label={l.toUpperCase()}
                title={l.toUpperCase()}
                onClick={() => setLang(l)}
              >
                {FLAGS[l]}
              </button>
            ))}
          </div>
        </header>
        <h2>{t('welcome.featuresTitle')}</h2>
        <ul>
          {FEATURES.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <h2>{t('welcome.keysTitle')}</h2>
        {touch ? (
          <p className="welcome__touch">{t('welcome.touch')}</p>
        ) : (
          <div className="welcome__keys">
            {CATEGORIES.map(({ title, keys }, i) => (
              <section key={title} className={i === 0 ? 'welcome__cat is-hot' : 'welcome__cat'}>
                <h3>{t(title)}</h3>
                <dl>
                  {keys.map(({ caps, label }) => (
                    <div key={label} className="welcome__key">
                      <dt>
                        {caps.map((group, g) => (
                          <span key={g} className="welcome__caps">
                            {g > 0 && <span className="welcome__or">/</span>}
                            {group.map((cap, c) => (
                              <kbd key={c}>{typeof cap === 'string' ? cap : t(cap.key)}</kbd>
                            ))}
                          </span>
                        ))}
                      </dt>
                      <dd>{t(label)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
        <footer className="welcome__footer welcome__footer--sticky">
          <label className="welcome__hide">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => {
                setHide(e.target.checked)
                saveHideWelcome(e.target.checked)
              }}
            />
            {t('welcome.hide')}
          </label>
          <button ref={start} type="button" className="welcome__start" onClick={onClose}>
            {t('welcome.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}
