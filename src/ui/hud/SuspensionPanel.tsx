import { useRef } from 'react'
import { loadColor, rgbToCss } from '@/game/vehicle'
import { vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

const RAD_TO_DEG = 180 / Math.PI

/** Top-view layout (SVG units): wheel centers, front at the top. Order FL, FR, RL, RR. */
const WHEEL_W = 14
const WHEEL_H = 30
const WHEELS = [
  { x: 38, y: 36 },
  { x: 102, y: 36 },
  { x: 38, y: 104 },
  { x: 102, y: 104 },
]
const TRAVEL_H = 32
const travelX = (i: number): number => (i % 2 === 0 ? 14 : 120)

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

  usePolling(() => {
    const t = vehicleTelemetry
    t.wheels.forEach((w, i) => {
      const c = WHEELS[i]!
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
      const [f, r] = t.articulation.map((a) => a * RAD_TO_DEG) as [number, number]
      articulation.current.textContent = `Artic. F ${signed(f)}° R ${signed(r)}° Σ ${Math.abs(f - r).toFixed(0)}°`
    }
  }, true)

  return (
    <HudPanel title="Suspension" className="suspension" startCollapsed={touch}>
      <svg className="suspension__top" viewBox="0 0 140 136" role="img" aria-label="Tire loads (kN) and suspension travel">
        <rect x="58" y="12" width="24" height="112" rx="3" className="suspension__frame" />
        <line x1="38" y1="36" x2="102" y2="36" className="suspension__axle" />
        <line x1="38" y1="104" x2="102" y2="104" className="suspension__axle" />
        <text x="70" y="8" className="suspension__small" textAnchor="middle">
          FRONT
        </text>
        {WHEELS.map((c, i) => (
          <g key={i}>
            <rect
              ref={(e) => void (tires.current[i] = e)}
              x={c.x - WHEEL_W / 2}
              y={c.y - WHEEL_H / 2}
              width={WHEEL_W}
              height={WHEEL_H}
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
              y={c.y + WHEEL_H / 2 + 12}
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
