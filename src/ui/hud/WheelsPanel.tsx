import { useMemo, useRef } from 'react'
import { VEHICLES, loadColor, rgbToCss, type AxleLayout } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

const RAD_TO_DEG = 180 / Math.PI

/** Top-view layout (SVG units), front at the top: axles spread between these heights, to scale. */
const WHEEL_W = 14
/** Tire length in the top view: shorter past three axles, so the panel stays compact. */
const WHEEL_H = 30
const WHEEL_H_COMPACT = 22
const FRONT_Y = 36
const REAR_Y = 104
const TRAVEL_H = 32
/** Closest two axle rows may sit, beyond the tire: room for its load label. */
const ROW_GAP_EXTRA = 18
/** Below the last row: half a tire and the load label. */
const BOTTOM_MARGIN = 32
const travelX = (i: number): number => (i % 2 === 0 ? 14 : 120)

/**
 * Wheel centers, axle by axle from the front, left then right (the telemetry order).
 * Rows are to scale, pushed apart where a tandem would make the tires overlap.
 */
const wheelLayout = (axles: AxleLayout[]) => {
  const wheelH = axles.length > 3 ? WHEEL_H_COMPACT : WHEEL_H
  const minGap = wheelH + ROW_GAP_EXTRA
  const first = axles[0]!.z
  const span = axles[axles.length - 1]!.z - first || 1
  const ys: number[] = []
  for (const a of axles) {
    const y = FRONT_Y + ((a.z - first) / span) * (REAR_Y - FRONT_Y)
    const prev = ys[ys.length - 1]
    ys.push(prev === undefined ? y : Math.max(y, prev + minGap))
  }
  const height = ys[ys.length - 1]! + BOTTOM_MARGIN
  return { ys, height, wheelH, labels: axleLabels(axles), wheels: ys.flatMap((y) => [{ x: 38, y }, { x: 102, y }]) }
}

/** Steered axles are the front group (F, or F1 F2…), the others the rear group (R, or R1 R2…). */
const axleLabels = (axles: AxleLayout[]): string[] => {
  const front = axles.filter((a) => a.steer > 0).length
  const rear = axles.length - front
  return axles.map((a, i) =>
    a.steer > 0 ? (front > 1 ? `F${i + 1}` : 'F') : rear > 1 ? `R${i - front + 1}` : 'R',
  )
}

const signed = (n: number, digits = 0): string => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`

/**
 * Suspension of the active vehicle: top view with tire loads (color + kN),
 * travel per corner, steering, and axle articulation.
 */
export const SuspensionPanel = ({ touch }: { touch: boolean }) => {
  const tires = useRef<(SVGRectElement | null)[]>([])
  const loads = useRef<(SVGTextElement | null)[]>([])
  const travels = useRef<(SVGRectElement | null)[]>([])
  const articulation = useRef<HTMLDivElement>(null)
  const active = useVehicleStore((s) => s.active)
  const { ys, height, wheelH, labels, wheels } = useMemo(() => wheelLayout(VEHICLES[active].spec.axles), [active])

  usePolling(() => {
    const t = vehicleTelemetry
    t.wheels.slice(0, t.axleCount * 2).forEach((w, i) => {
      const c = wheels[i]
      if (!c) return
      const tire = tires.current[i]
      if (tire) {
        tire.setAttribute('fill', rgbToCss(loadColor(w.loadRatio, w.inContact)))
        tire.setAttribute('transform', `rotate(${(w.steer * RAD_TO_DEG).toFixed(1)} ${c.x} ${c.y})`)
      }
      const load = loads.current[i]
      if (load) load.textContent = w.inContact ? (w.load / 1000).toFixed(1) : 'air'
      const bar = travels.current[i]
      if (bar) {
        const h = w.travel * TRAVEL_H
        bar.setAttribute('y', String(c.y + TRAVEL_H / 2 - h))
        bar.setAttribute('height', String(h))
        bar.setAttribute('class', w.travel > 0.95 || w.travel < 0.05 ? 'suspension__travel is-limit' : 'suspension__travel')
      }
    })
    if (articulation.current) {
      const deg = t.articulation.slice(0, t.axleCount).map((a) => a * RAD_TO_DEG)
      const each = deg.map((d, i) => `${labels[i] ?? ''} ${signed(d)}°`).join(' ')
      articulation.current.textContent = `Artic. ${each} Σ ${Math.abs(deg[0]! - deg[deg.length - 1]!).toFixed(0)}°`
    }
  }, true)

  return (
    <HudPanel title="Suspension" className="suspension" startCollapsed={touch}>
      <svg className="suspension__top" viewBox={`0 0 140 ${height}`} role="img" aria-label="Tire loads (kN) and suspension travel">
        <rect x="58" y="12" width="24" height={height - 24} rx="3" className="suspension__frame" />
        {ys.map((y) => (
          <line key={y} x1="38" y1={y} x2="102" y2={y} className="suspension__axle" />
        ))}
        <text x="70" y="8" className="suspension__small" textAnchor="middle">
          FRONT
        </text>
        {wheels.map((c, i) => (
          <g key={i}>
            <rect
              ref={(e) => void (tires.current[i] = e)}
              x={c.x - WHEEL_W / 2}
              y={c.y - wheelH / 2}
              width={WHEEL_W}
              height={wheelH}
              rx="3"
              className="suspension__tire"
            />
            {/* Travel: empty = full droop, full = bump; the tick marks the rest length. */}
            <rect x={travelX(i)} y={c.y - TRAVEL_H / 2} width="6" height={TRAVEL_H} className="suspension__travel-bg" />
            <rect ref={(e) => void (travels.current[i] = e)} x={travelX(i)} width="6" className="suspension__travel" />
            <line x1={travelX(i) - 2} x2={travelX(i) + 8} y1={c.y} y2={c.y} className="suspension__rest" />
            <text
              ref={(e) => void (loads.current[i] = e)}
              x={c.x}
              y={c.y + wheelH / 2 + 12}
              textAnchor="middle"
              className="suspension__load"
            />
          </g>
        ))}
      </svg>
      <div className="suspension__articulation" ref={articulation} />
      <div className="suspension__legend">
        kN
        <span style={{ background: rgbToCss(loadColor(0.3, true)) }} title="light" />
        <span style={{ background: rgbToCss(loadColor(1, true)) }} title="nominal" />
        <span style={{ background: rgbToCss(loadColor(2, true)) }} title="overloaded" />
        <span style={{ background: rgbToCss(loadColor(0, false)) }} title="airborne" />
      </div>
    </HudPanel>
  )
}
