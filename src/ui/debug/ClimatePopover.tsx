import { useLayoutEffect, useRef, useState } from 'react'
import { CYCLE_MINUTES, SEASONS, formatHour } from '@/game/climate'
import { useT } from '@/i18n'
import { climateClock, setHour, useClimateStore } from '@/state/climateStore'
import { usePolling } from '@/ui/hud/HudPanel'

const MOMENTS = [
  { key: 'climate.dawn', hour: 7 },
  { key: 'climate.noon', hour: 13 },
  { key: 'climate.dusk', hour: 19 },
  { key: 'climate.night', hour: 0 },
] as const

/** Kept this far inside the screen. */
const MARGIN = 8

/** Whole minutes: the popover renders again only when the time it shows changes. */
const shownHour = (): number => Math.floor(climateClock.hour * 60) / 60

/** Season, time and day length, centered under `anchor` as far as the screen allows. */
export const ClimatePopover = ({ anchor }: { anchor: HTMLElement }) => {
  const t = useT()
  const season = useClimateStore((s) => s.season)
  const cycleMinutes = useClimateStore((s) => s.cycleMinutes)
  const [hour, setShown] = useState(shownHour)
  usePolling(() => setShown(shownHour()), true)
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    const field = anchor.getBoundingClientRect()
    const width = ref.current!.offsetWidth
    const centered = field.left + field.width / 2 - width / 2
    setPosition({ left: Math.max(MARGIN, Math.min(centered, window.innerWidth - width - MARGIN)), top: field.bottom + 6 })
  }, [anchor])

  const pickHour = (value: number) => {
    setHour(value)
    setShown(value)
  }
  // A focused slider would keep taking the arrow keys while driving.
  const release = (e: { currentTarget: HTMLInputElement }) => e.currentTarget.blur()

  return (
    <div ref={ref} className="climate-popover" style={position} role="dialog" aria-label={t('climate.settings')}>
      <span>{t('climate.season')}</span>
      <div className="quick-panel__options climate-popover__grid">
        {SEASONS.map((id) => (
          <button key={id} type="button" aria-pressed={id === season} className={id === season ? 'is-on' : undefined} onClick={() => useClimateStore.setState({ season: id })}>
            {t(`climate.${id}`)}
          </button>
        ))}
      </div>
      <label>
        <span>
          {t('climate.hour')} <b>{formatHour(hour)}</b>
        </span>
        <input type="range" min={0} max={23.75} step={0.25} value={hour} onChange={(e) => pickHour(Number(e.target.value))} onPointerUp={release} />
      </label>
      <div className="quick-panel__options">
        {MOMENTS.map((m) => (
          <button key={m.key} type="button" onClick={() => pickHour(m.hour)}>
            {t(m.key)}
          </button>
        ))}
      </div>
      <label>
        <span>
          {t('climate.cycle')} <b>{t('climate.minutes', { minutes: cycleMinutes })}</b>
        </span>
        <input
          type="range"
          min={CYCLE_MINUTES.min}
          max={CYCLE_MINUTES.max}
          step={1}
          value={cycleMinutes}
          onChange={(e) => useClimateStore.setState({ cycleMinutes: Number(e.target.value) })}
          onPointerUp={release}
        />
      </label>
    </div>
  )
}
