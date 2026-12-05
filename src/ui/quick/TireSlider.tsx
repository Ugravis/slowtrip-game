import { Gauge } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { MAX_PRESSURE, MIN_PRESSURE, PRESSURE_PRESETS } from '@/game/vehicle'
import { useT } from '@/i18n'
import { useVehicleStore } from '@/state/vehicleStore'

export const TIRE_STEP = 0.05

/** Pressure at a share (0 to 1) of the slider's width, on the slider's step. */
export const pressureAt = (share: number): number => {
  const bar = MIN_PRESSURE + Math.min(Math.max(share, 0), 1) * (MAX_PRESSURE - MIN_PRESSURE)
  return Math.round(bar / TIRE_STEP) * TIRE_STEP
}

const percentOf = (bar: number): number => ((bar - MIN_PRESSURE) / (MAX_PRESSURE - MIN_PRESSURE)) * 100

interface Props {
  /** Pressure of the hovered preset: shown in place of the target until it runs. */
  preview?: number
  /** The presets, as quick menu options (hovered and run like the others). */
  children: ReactNode
}

/**
 * Tire pressure in the quick menu: one slider, applied as it moves, a tick under it at each ground preset
 * (as on the HUD's tire panel), the presets in a row under it.
 * With the mouse captured, the menu drives the slider from its stand-in cursor (`data-quick-slider`).
 */
export const TireSlider = ({ preview, children }: Props) => {
  const t = useT()
  const target = useVehicleStore((s) => s.vehicles[s.active].tirePressure)
  const setTirePressure = useVehicleStore((s) => s.setTirePressure)
  const shown = preview ?? target
  return (
    <div className="quick-menu__tires">
      <div className="quick-menu__tires-head">
        <Gauge size={14} aria-hidden />
        <span>{t('quick.tires')}</span>
        <span className={`quick-menu__tires-value ${preview !== undefined ? 'is-preview' : ''}`}>{shown.toFixed(2)} bar</span>
      </div>
      <input
        type="range"
        data-quick-slider
        min={MIN_PRESSURE}
        max={MAX_PRESSURE}
        step={TIRE_STEP}
        value={shown}
        // The track's filled part (see QuickMenu.css).
        style={{ '--fill': `${percentOf(shown)}%` } as CSSProperties}
        aria-label={t('tires.aria')}
        onChange={(e) => setTirePressure(Number(e.currentTarget.value))}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
      <div className="quick-menu__ticks" aria-hidden>
        {PRESSURE_PRESETS.map((p) => (
          <span key={p.label} style={{ left: `${percentOf(p.pressure)}%` }} />
        ))}
      </div>
      <div className="quick-menu__presets">{children}</div>
    </div>
  )
}
