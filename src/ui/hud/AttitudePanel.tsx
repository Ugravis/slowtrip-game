import { useRef, type ReactNode } from 'react'
import { gradePercent } from '@/game/vehicle'
import { useT } from '@/i18n'
import { vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

const RAD_TO_DEG = 180 / Math.PI
/** Warning / danger grades in %: climbing tolerates more than leaning (rollover). */
const PITCH_LIMITS = [30, 50] as const
const ROLL_LIMITS = [20, 35] as const

/** Gauge pivot, in SVG units. */
const CX = 40
const CY = 26

const level = (grade: number, [warn, danger]: readonly [number, number]): string =>
  Math.abs(grade) >= danger ? 'is-danger' : Math.abs(grade) >= warn ? 'is-warn' : ''

interface Gauge {
  pivot: SVGGElement | null
  value: HTMLSpanElement | null
  grade: HTMLSpanElement | null
  root: HTMLDivElement | null
}

const createGauge = (): Gauge => ({ pivot: null, value: null, grade: null, root: null })

/**
 * Inclinometer: side and rear silhouettes pivot with the body against a fixed
 * horizon. Degrees in large, grade (%) below; amber then red near the limits.
 */
export const AttitudePanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const pitch = useRef(createGauge())
  const roll = useRef(createGauge())

  usePolling(() => {
    const tele = vehicleTelemetry
    const set = (g: Gauge, angle: number, limits: readonly [number, number]): void => {
      const deg = angle * RAD_TO_DEG
      const grade = gradePercent(angle)
      // SVG rotates clockwise: nose up / right side up are counter-clockwise in these views.
      g.pivot?.setAttribute('transform', `rotate(${(-deg).toFixed(1)} ${CX} ${CY})`)
      if (g.value) g.value.textContent = `${Math.abs(deg).toFixed(0)}°`
      if (g.grade) g.grade.textContent = `${Math.abs(grade).toFixed(0)} %`
      if (g.root) g.root.className = `attitude__gauge ${level(grade, limits)}`
    }
    set(pitch.current, tele.pitch, PITCH_LIMITS)
    set(roll.current, tele.roll, ROLL_LIMITS)
  }, true)

  return (
    <HudPanel title={t('attitude.title')} className="attitude" startCollapsed={touch}>
      <div className="attitude__row">
        <GaugeView gauge={pitch.current} label={t('attitude.pitch')}>
          {/* Side view, facing right (forward). */}
          <path d="M8 26 V18 H28 L35 10 H50 L56 18 L72 20 V26 Z" />
          <circle cx="20" cy="28" r="6" />
          <circle cx="60" cy="28" r="6" />
        </GaugeView>
        <GaugeView gauge={roll.current} label={t('attitude.roll')}>
          {/* Rear view: cab on the body, two tires. */}
          <path d="M27 18 L29 8 H51 L53 18 Z" />
          <path d="M18 18 H62 V27 H18 Z" />
          <rect x="17" y="26" width="9" height="11" rx="2" />
          <rect x="54" y="26" width="9" height="11" rx="2" />
        </GaugeView>
      </div>
    </HudPanel>
  )
}

const GaugeView = ({ gauge, label, children }: { gauge: Gauge; label: string; children: ReactNode }) => (
  <div className="attitude__gauge" ref={(e) => void (gauge.root = e)}>
    <svg viewBox="0 0 80 44" className="attitude__svg" aria-hidden="true">
      <line x1="2" x2="78" y1={CY + 10} y2={CY + 10} className="attitude__horizon" />
      <g ref={(e) => void (gauge.pivot = e)} className="attitude__vehicle">
        {children}
      </g>
    </svg>
    <span className="attitude__value" ref={(e) => void (gauge.value = e)}>
      0°
    </span>
    <span className="attitude__label">
      {label} · <span ref={(e) => void (gauge.grade = e)}>0 %</span>
    </span>
  </div>
)
