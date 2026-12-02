import { useEffect, useRef } from 'react'
import { crankDisplay, crankGlow } from '@/game/vehicle'
import { useT } from '@/i18n'
import { vehicleTelemetry } from '@/state/vehicleStore'
import './IgnitionPrompt.css'

const SIZE = 56
const STROKE = 3
/** The ring's outer edge is the dial's: nothing dark around it. */
const RING_RADIUS = (SIZE - STROKE) / 2
const ICON_SCALE = 1.2
const ICON_OFFSET = (SIZE - 24 * ICON_SCALE) / 2
const RING_LENGTH = 2 * Math.PI * RING_RADIUS
/** Engine block outline (Material Design Icons "engine", 24 × 24). */
const ENGINE_PATH = 'M7,4V6H10V8H7L5,10V13H3V10H1V18H3V15H5V18H8L10,20H18V16H20V19H23V9H20V12H18V8H12V6H15V4H7Z'

/**
 * Driving, center screen while the ignition key is held: an engine with a ring filling around it
 * (see `crankDisplay`), flickering like the engine block does (`crankGlow`); red, with a note, on
 * a dry tank or a broken engine, where it stays full, with its note, until the key is let go. Polled each frame and
 * written to the DOM directly: no React render while it fills.
 */
export const IgnitionPrompt = () => {
  const t = useT()
  const boxRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<SVGCircleElement>(null)
  const noteRef = useRef<HTMLSpanElement>(null)
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    let frame = 0
    let shown = ''
    const tick = (): void => {
      frame = requestAnimationFrame(tick)
      const box = boxRef.current
      const ring = ringRef.current
      if (!box || !ring) return
      const { crank, crankFailed, fuelLevel, damage } = vehicleTelemetry
      const state = crank > 0 || crankFailed ? (fuelLevel <= 0 ? 'dry' : damage >= 1 ? 'broken' : 'cranking') : ''
      if (state) {
        // The starter keeps grinding while the key is held: the ring stays full once the crank failed.
        ring.style.strokeDashoffset = crankFailed ? '0' : String(RING_LENGTH * (1 - crankDisplay(crank)))
        ring.style.opacity = String(crankGlow(1, performance.now() / 1000))
      }
      if (state === shown) return
      shown = state
      box.hidden = !state
      // Either way the engine cannot start: red, with the reason.
      box.classList.toggle('is-dry', state === 'dry' || state === 'broken')
      if (noteRef.current && state !== 'cranking' && state) noteRef.current.textContent = tRef.current(state === 'dry' ? 'ignition.dry' : 'ignition.broken')
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="ignition-prompt" ref={boxRef} hidden>
      <svg className="ignition-prompt__dial" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        <circle className="ignition-prompt__disc" cx={SIZE / 2} cy={SIZE / 2} r={RING_RADIUS} />
        {/* Starts at 12 o'clock. */}
        <circle
          className="ignition-prompt__ring"
          ref={ringRef}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RING_RADIUS}
          strokeWidth={STROKE}
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH}
        />
        <path className="ignition-prompt__engine" d={ENGINE_PATH} transform={`translate(${ICON_OFFSET} ${ICON_OFFSET}) scale(${ICON_SCALE})`} />
      </svg>
      <span className="ignition-prompt__dry" ref={noteRef}>
        {t('ignition.dry')}
      </span>
    </div>
  )
}
