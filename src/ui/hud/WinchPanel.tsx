import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { NEUTRAL_AXES, inputManager } from '@/game/input'
import { VEHICLES } from '@/game/vehicle'
import { CABLE_LENGTH, type Anchor } from '@/game/winch'
import { useT, type MessageKey } from '@/i18n'
import { useVehicleStore } from '@/state/vehicleStore'
import { activeWinches, isSelected, reachableAnchors, selectedWinch, useWinchStore, winchMenuOpen } from '@/state/winchStore'
import './WinchPanel.css'

const SOURCE_ID = 'winch-panel'
const POLL_MS = 100
/** Bar turns amber from this share of the rated pull. */
const HIGH_LOAD = 0.75

const kn = (n: number): string => (n / 1000).toFixed(1)
const bits = (mask: number): number => mask.toString(2).replace(/0/g, '').length

/**
 * Winch menu, bottom-center above the vehicle bar: a row per winch (state, line pull against the
 * rated pull, cable out), the selected ones marked. Tab or a click on a row selects one winch; with
 * several, each row's checkbox combines hooked winches, and "all" selects every hooked one. The
 * drum buttons are held like the Y / H keys and drive the whole selection. Readouts are polled
 * outside React renders.
 */
export const WinchPanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const specs = useVehicleStore((s) => VEHICLES[s.active].spec.winches)
  const selecting = useWinchStore((s) => s.selecting)
  const selection = useWinchStore((s) => s.selection)
  const hooked = useWinchStore((s) => s.hooked)
  const menuOpen = useWinchStore(winchMenuOpen)
  const [inReach, setInReach] = useState(0)
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  const pulls = useRef<(HTMLSpanElement | null)[]>([])
  const cables = useRef<(HTMLSpanElement | null)[]>([])

  // Anchors in reach while picking: a handful of cable traces, ten times a second.
  useEffect(() => {
    if (!selecting) return
    const list: Anchor[] = []
    const poll = (): void => {
      const w = selectedWinch()
      setInReach(w ? reachableAnchors(w, list) : 0)
    }
    poll()
    const id = window.setInterval(poll, POLL_MS)
    return () => window.clearInterval(id)
  }, [selecting, selection])

  useEffect(() => {
    if (!hooked) return
    const id = window.setInterval(() => {
      activeWinches().forEach((w, i) => {
        if (!w.attached) return
        const load = w.tension / w.capacity
        const bar = bars.current[i]
        if (bar) {
          bar.style.transform = `scaleX(${Math.min(1, load)})`
          bar.classList.toggle('is-high', load >= HIGH_LOAD && !w.stalled)
          bar.classList.toggle('is-stalled', w.stalled)
        }
        const pull = pulls.current[i]
        if (pull) pull.textContent = `${kn(w.tension)} / ${kn(w.capacity)} kN${w.stalled ? ` · ${t('winch.stalled')}` : ''}`
        const cable = cables.current[i]
        if (cable) cable.textContent = `${t('winch.cable')} ${w.length.toFixed(1)} / ${w.cableLength} m`
      })
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [hooked, t])

  // Held buttons: a separate input source, merged with the keyboard's Y / H.
  const drive = (v: number) => (e: PointerEvent<HTMLButtonElement>): void => {
    if (v !== 0) e.currentTarget.setPointerCapture(e.pointerId)
    inputManager.setAxes(SOURCE_ID, { ...NEUTRAL_AXES, winch: v })
  }
  useEffect(() => () => inputManager.clearSource(SOURCE_ID), [])
  const selectionHooked = (selection & hooked) !== 0
  useEffect(() => {
    if (!selectionHooked) inputManager.clearSource(SOURCE_ID)
  }, [selectionHooked])

  if (!specs?.length || !menuOpen) return null
  const store = useWinchStore.getState()
  const key = (k: string) => !touch && <kbd>{k}</kbd>
  const multiple = bits(selection) > 1
  const action: MessageKey = selecting ? 'winch.cancel' : multiple ? 'winch.detachAll' : selectionHooked ? 'winch.detach' : 'winch.hook'
  const several = specs.length > 1
  const allHooked = several && bits(hooked) >= 2 && selection === hooked

  return (
    <div className={`winch-panel ${touch ? 'winch-panel--touch' : ''} ${multiple ? 'is-multiple' : ''}`}>
      <div className="winch-panel__head">
        <span className="winch-panel__title">{t('winch.title')}</span>
        {several && (
          <span className="winch-panel__switch">
            {key('Tab')}
            {t('winch.switch')}
          </span>
        )}
        {several && bits(hooked) >= 2 && (
          <button
            className={`winch-panel__all ${allHooked ? 'is-active' : ''}`}
            aria-pressed={allHooked}
            onClick={() => (allHooked ? store.select(Math.log2(hooked & -hooked)) : store.selectHooked())}
          >
            {t('winch.all')}
          </button>
        )}
      </div>

      <div className="winch-panel__rows">
        {specs.map((spec, i) => {
          const isHooked = (hooked & (1 << i)) !== 0
          const active = isSelected(selection, i)
          const picking = selecting && active
          const name = t(`winch.${spec.label}`)
          return (
            // The row selects its winch alone; the checkbox (and the keyboard, through it) combines.
            <div key={spec.label} className={`winch-row ${active ? 'is-active' : ''}`} onClick={() => store.select(i)}>
              {several && (
                <input
                  type="checkbox"
                  className="winch-row__check"
                  aria-label={name}
                  checked={active}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => store.toggleSelected(i)}
                />
              )}
              <span className="winch-row__name">{name}</span>
              {isHooked ? (
                <span className="winch-row__gauge" title={t('winch.tensionHint')}>
                  <span className="winch-row__track">
                    <span ref={(el) => void (bars.current[i] = el)} className="winch-row__bar" />
                  </span>
                  <span ref={(el) => void (pulls.current[i] = el)} className="winch-row__value" />
                  <span ref={(el) => void (cables.current[i] = el)} className="winch-row__cable" />
                </span>
              ) : picking ? (
                <span className="winch-row__hint">
                  {inReach > 0
                    ? `${t(touch ? 'winch.pickTouch' : 'winch.pick')} · ${t('winch.inReach', { count: inReach, range: CABLE_LENGTH })}`
                    : t('winch.none', { range: CABLE_LENGTH })}
                </span>
              ) : (
                <span className="winch-row__idle">{t('winch.stowed')}</span>
              )}
            </div>
          )
        })}
      </div>

      <div className="winch-panel__actions">
        {selectionHooked && (
          <>
            <button className="is-drum" onPointerDown={drive(1)} onPointerUp={drive(0)} onPointerCancel={drive(0)} onLostPointerCapture={drive(0)}>
              {key('Y')}
              {t('winch.in')}
            </button>
            <button className="is-drum" onPointerDown={drive(-1)} onPointerUp={drive(0)} onPointerCancel={drive(0)} onLostPointerCapture={drive(0)}>
              {key('H')}
              {t('winch.out')}
            </button>
          </>
        )}
        <button onClick={store.toggle}>
          {key('T')}
          {t(action)}
        </button>
      </div>
    </div>
  )
}
