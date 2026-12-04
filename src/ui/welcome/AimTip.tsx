import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { loadHideAimTip, saveHideAimTip } from '@/state/welcomeStorage'
import './WelcomePopup.css'

interface Props {
  /** `aim`: the player clicked or pressed a key, the scene takes the mouse (the gesture the browser asks for). */
  onClose: (aim: boolean) => void
}

/**
 * Small tip after the welcome popup (desktop): the browser lets the scene take the mouse only on a click
 * or a key press, so this says how to enter aim mode and how to get the cursor back. Shown on every page
 * load unless its own "don't show again" is ticked. A click beside it or on its button, or a key, enters
 * aim mode; Esc just closes it.
 */
export const AimTip = ({ onClose }: Props) => {
  const t = useT()
  const [hide, setHide] = useState(loadHideAimTip)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault()
      onClose(e.code !== 'Escape')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="welcome welcome--tip" onPointerDown={(e) => e.target === e.currentTarget && onClose(true)}>
      <div className="welcome__card welcome__card--tip" role="dialog" aria-modal="true" aria-labelledby="aim-tip-title">
        <h2 id="aim-tip-title">{t('aimTip.title')}</h2>
        <p>
          <kbd>{t('welcome.cap.click')}</kbd> {t('aimTip.click')}
        </p>
        <p>
          <kbd>Esc</kbd> {t('aimTip.esc')}
        </p>
        <footer className="welcome__footer">
          <label className="welcome__hide">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => {
                setHide(e.target.checked)
                saveHideAimTip(e.target.checked)
              }}
            />
            {t('welcome.hide')}
          </label>
          <button type="button" className="welcome__start" onClick={() => onClose(true)}>
            {t('aimTip.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}
