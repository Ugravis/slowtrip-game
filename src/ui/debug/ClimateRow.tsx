import { Pause, Play, Settings } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { formatHour, type Season } from '@/game/climate'
import { useT } from '@/i18n'
import { climateClock, useClimateStore } from '@/state/climateStore'
import { usePolling } from '@/ui/hud/HudPanel'
import { ClimatePopover } from './ClimatePopover'

/** Climate row: season, game time, stop time, settings. All but the stop button open the same popover under themselves. */
export const ClimateRow = () => {
  const t = useT()
  const season: Season = useClimateStore((s) => s.season)
  const paused = useClimateStore((s) => s.paused)
  const [clock, setClock] = useState(() => formatHour(climateClock.hour))
  usePolling(() => setClock(formatHour(climateClock.hour)), true)
  /** The field the popover hangs under, null when closed. */
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    const field = e.currentTarget
    setAnchor((open) => (open === field ? null : field))
  }

  useEffect(() => {
    if (!anchor) return
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setAnchor(null)
    }
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [anchor])

  const field = (label: string, content: string) => (
    <button type="button" title={label} aria-expanded={anchor?.title === label} onClick={toggle}>
      {content}
    </button>
  )

  return (
    <div ref={root} className="quick-panel__row" role="group" aria-label={t('climate.title')}>
      <span className="quick-panel__label">{t('climate.title').toLowerCase()}</span>
      <div className="quick-panel__options">
        {field(t('climate.season'), t(`climate.${season}`))}
        {field(t('climate.hour'), clock)}
        <button
          type="button"
          className="quick-panel__icon"
          title={t(paused ? 'climate.resume' : 'climate.pause')}
          aria-label={t(paused ? 'climate.resume' : 'climate.pause')}
          onClick={() => useClimateStore.setState({ paused: !paused })}
        >
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>
        <button type="button" className="quick-panel__icon" title={t('climate.settings')} aria-label={t('climate.settings')} onClick={toggle}>
          <Settings size={13} />
        </button>
      </div>
      {anchor && <ClimatePopover anchor={anchor} />}
    </div>
  )
}
