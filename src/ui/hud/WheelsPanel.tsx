import { useMemo, useRef } from 'react'
import { useT, type MessageKey } from '@/i18n'
import { loadColor, rgbToCss, type AxleLayout } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'
import { vehicleSpecs } from '@/state/liveSpecs'

const RAD_TO_DEG = 180 / Math.PI

/** Top-view layout (SVG units), front at the top: axles spread between these heights, to scale. */
const VIEW_W = 184
const WHEEL_W = 14
/** Tire length in the top view: shorter past three axles, so the panel stays compact. */
const WHEEL_H = 30
const WHEEL_H_COMPACT = 22
const FRONT_Y = 34
const REAR_Y = 104
/** Closest two axle rows may sit, beyond the tire. */
const ROW_GAP_EXTRA = 6
/** Extra room between the front (steered) and rear axle groups, for the separator. */
const GROUP_GAP = 10
/** Columns from the center, left side; the right side mirrors them. Outward: frame, travel, tire, text. */
const CENTER_X = VIEW_W / 2
const FRAME_HALF = 13
const TRAVEL_DX = 21
const TRAVEL_W = 6
const TIRE_DX = 38
const TEXT_DX = 49
/** Tracked vehicles: the belt drawn down each side's road wheels, through their centers. */
const BELT_W = 5

/**
 * Wheel centers, axle by axle from the front, left then right (the telemetry order).
 * Rows are to scale, pushed apart where a tandem would make the tires overlap, and the front
 * group set apart from the rear one when either holds several axles.
 */
const wheelLayout = (axles: AxleLayout[]) => {
  const wheelH = axles.length > 3 ? WHEEL_H_COMPACT : WHEEL_H
  const minGap = wheelH + ROW_GAP_EXTRA
  const first = axles[0]!.z
  const span = axles[axles.length - 1]!.z - first || 1
  const frontCount = axles.filter((a) => a.steer > 0).length
  const grouped = axles.length > 2 && frontCount > 0 && frontCount < axles.length
  const ys: number[] = []
  for (const [i, a] of axles.entries()) {
    const y = FRONT_Y + ((a.z - first) / span) * (REAR_Y - FRONT_Y)
    const prev = ys[ys.length - 1]
    const gap = minGap + (grouped && i === frontCount ? GROUP_GAP : 0)
    ys.push(prev === undefined ? y : Math.max(y, prev + gap))
  }
  const separatorY = grouped ? (ys[frontCount - 1]! + ys[frontCount]!) / 2 : null
  const height = ys[ys.length - 1]! + wheelH / 2 + 6
  const steerable = axles.flatMap((a) => {
    const s = a.steer > 0 || a.rearSteer === true
    return [s, s]
  })
  const wheels = ys.flatMap((y) =>
    ([-1, 1] as const).map((side) => ({
      y,
      x: CENTER_X + side * TIRE_DX,
      travelX: CENTER_X + side * TRAVEL_DX - TRAVEL_W / 2,
      textX: CENTER_X + side * TEXT_DX,
      anchor: side < 0 ? ('end' as const) : ('start' as const),
    })),
  )
  return { ys, height, wheelH, separatorY, steerable, labels: axleLabels(axles), wheels }
}

/** Steered axles are the front group (F, or F1 F2…), the others the rear group (R, or R1 R2…). */
const axleLabels = (axles: AxleLayout[]): string[] => {
  const front = axles.filter((a) => a.steer > 0).length
  const rear = axles.length - front
  return axles.map((a, i) =>
    a.steer > 0 ? (front > 1 ? `F${i + 1}` : 'F') : rear > 1 ? `R${i - front + 1}` : 'R',
  )
}

const signed = (n: number): string => `${Math.round(n) >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}°`

/** Legend of the tire colors: short label, hint, load ratio, in contact. */
const LOAD_SCALE: [MessageKey, MessageKey, number, boolean][] = [
  ['wheels.legend.light', 'wheels.legend.lightHint', 0.3, true],
  ['wheels.legend.ok', 'wheels.legend.okHint', 1, true],
  ['wheels.legend.high', 'wheels.legend.highHint', 2, true],
  ['wheels.legend.air', 'wheels.legend.airHint', 0, false],
]

/**
 * Wheels of the active vehicle, seen from above: per wheel its vertical load (tire color and kN),
 * steering angle (steerable wheels only) and suspension travel (bar beside the frame);
 * per axle, its tilt against the chassis. Front and rear axle groups are set apart.
 */
export const WheelsPanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const tires = useRef<(SVGRectElement | null)[]>([])
  const loads = useRef<(SVGTextElement | null)[]>([])
  const angles = useRef<(SVGTextElement | null)[]>([])
  const travels = useRef<(SVGRectElement | null)[]>([])
  const tilts = useRef<(SVGTextElement | null)[]>([])
  const active = useVehicleStore((s) => s.active)
  const { ys, height, wheelH, separatorY, steerable, labels, wheels } = useMemo(
    () => wheelLayout(vehicleSpecs[active].axles),
    [active],
  )
  const tracked = vehicleSpecs[active].kind === 'tracked'

  usePolling(() => {
    const tele = vehicleTelemetry
    tele.wheels.slice(0, tele.axleCount * 2).forEach((w, i) => {
      const c = wheels[i]
      if (!c) return
      const tire = tires.current[i]
      if (tire) {
        tire.setAttribute('fill', rgbToCss(loadColor(w.loadRatio, w.inContact)))
        tire.setAttribute('transform', `rotate(${(w.steer * RAD_TO_DEG).toFixed(1)} ${c.x} ${c.y})`)
      }
      const load = loads.current[i]
      if (load) load.textContent = w.inContact ? `${(w.load / 1000).toFixed(1)} kN` : t('wheels.inAir')
      const angle = angles.current[i]
      if (angle) angle.textContent = signed(w.steer * RAD_TO_DEG)
      const bar = travels.current[i]
      if (bar) {
        const h = w.travel * wheelH
        bar.setAttribute('y', String(c.y + wheelH / 2 - h))
        bar.setAttribute('height', String(h))
        bar.setAttribute('class', w.travel > 0.95 || w.travel < 0.05 ? 'wheels__travel is-limit' : 'wheels__travel')
      }
    })
    tele.articulation.slice(0, tele.axleCount).forEach((a, i) => {
      const el = tilts.current[i]
      if (el) el.textContent = signed(a * RAD_TO_DEG)
    })
  }, true)

  return (
    <HudPanel title={t('wheels.title')} className="wheels" startCollapsed={touch}>
      <svg
        className="wheels__top"
        viewBox={`0 0 ${VIEW_W} ${height}`}
        role="img"
        aria-label={t('wheels.aria')}
      >
        {/* Column headers, colored like the values under them. */}
        {wheels.slice(0, 2).map((c) => (
          <text key={c.anchor} x={c.textX} y="9" textAnchor={c.anchor} className="wheels__head">
            {t('wheels.head.load')} <tspan className="wheels__head-steer">{t('wheels.head.steer')}</tspan>
          </text>
        ))}
        <text x={CENTER_X} y="9" textAnchor="middle" className="wheels__head">
          {t('wheels.front')}
        </text>
        <rect
          x={CENTER_X - FRAME_HALF}
          y="14"
          width={FRAME_HALF * 2}
          height={height - 18}
          rx="3"
          className="wheels__frame"
        />
        {separatorY !== null && (
          <line x1="2" x2={VIEW_W - 2} y1={separatorY} y2={separatorY} className="wheels__group" />
        )}
        {ys.map((y, a) => (
          <g key={y}>
            <line x1={CENTER_X - TIRE_DX} y1={y} x2={CENTER_X + TIRE_DX} y2={y} className="wheels__axle" />
            <text x={CENTER_X} y={y - 3} textAnchor="middle" className="wheels__axle-name">
              {(labels[a]![0] === 'F' ? t('wheels.axle.front') : t('wheels.axle.rear')) + labels[a]!.slice(1)}
            </text>
            <text
              ref={(e) => void (tilts.current[a] = e)}
              x={CENTER_X}
              y={y + 8}
              textAnchor="middle"
              className="wheels__tilt"
            />
          </g>
        ))}
        {wheels.map((c, i) => (
          <g key={i}>
            <rect
              ref={(e) => void (tires.current[i] = e)}
              x={c.x - WHEEL_W / 2}
              y={c.y - wheelH / 2}
              width={WHEEL_W}
              height={wheelH}
              rx="3"
              className="wheels__tire"
            />
            {/* Travel: empty = full droop, full = bump; the tick marks the rest length. */}
            <rect x={c.travelX} y={c.y - wheelH / 2} width={TRAVEL_W} height={wheelH} className="wheels__travel-bg" />
            <rect ref={(e) => void (travels.current[i] = e)} x={c.travelX} width={TRAVEL_W} className="wheels__travel" />
            <line x1={c.travelX - 1} x2={c.travelX + TRAVEL_W + 1} y1={c.y} y2={c.y} className="wheels__rest" />
            <text
              ref={(e) => void (loads.current[i] = e)}
              x={c.textX}
              y={steerable[i] ? c.y - 1 : c.y + 3}
              textAnchor={c.anchor}
              className="wheels__load"
            />
            {steerable[i] && (
              <text
                ref={(e) => void (angles.current[i] = e)}
                x={c.textX}
                y={c.y + 9}
                textAnchor={c.anchor}
                className="wheels__steer"
              />
            )}
          </g>
        ))}
        {tracked &&
          wheels.slice(0, 2).map((c) => (
            <rect
              key={c.anchor}
              x={c.x - BELT_W / 2}
              y={ys[0]! - wheelH / 2}
              width={BELT_W}
              height={ys[ys.length - 1]! - ys[0]! + wheelH}
              className="wheels__belt"
            />
          ))}
      </svg>
      <div className="wheels__legend">
        <span>{t('wheels.legend.title')}</span>
        {LOAD_SCALE.map(([name, hint, ratio, contact]) => (
          <span key={name} className="wheels__swatch" title={t(hint)}>
            <i style={{ background: rgbToCss(loadColor(ratio, contact)) }} />
            {t(name)}
          </span>
        ))}
      </div>
      <div className="wheels__legend">
        <span>
          <i className="wheels__key wheels__key--travel" /> {t('wheels.legend.travel')}
        </span>
        <span>
          <b className="wheels__tilt-key">±°</b> {t('wheels.legend.tilt')}
        </span>
      </div>
    </HudPanel>
  )
}
