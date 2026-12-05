import { useRef } from 'react'
import { useT, type MessageKey } from '@/i18n'
import { MAX_PRESSURE, MIN_PRESSURE, NOMINAL_PRESSURE, PRESSURE_PRESETS, ROAD_ROLLING, tireEffect } from '@/game/vehicle'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { HudPanel, usePolling } from './HudPanel'

const STEP = 0.05
/** Readout tolerance: the tires count as at target within it. */
const SETTLED = 0.01
const ROAD = tireEffect(NOMINAL_PRESSURE)

/** Preset label (game data, English) to its message keys. */
export const PRESET_KEYS: Record<string, { label: MessageKey; hint: MessageKey }> = {
  Road: { label: 'tires.preset.road', hint: 'tires.preset.roadHint' },
  Gravel: { label: 'tires.preset.gravel', hint: 'tires.preset.gravelHint' },
  Mud: { label: 'tires.preset.mud', hint: 'tires.preset.mudHint' },
  Rock: { label: 'tires.preset.rock', hint: 'tires.preset.rockHint' },
  Sand: { label: 'tires.preset.sand', hint: 'tires.preset.sandHint' },
}

const percentOf = (bar: number): number => ((bar - MIN_PRESSURE) / (MAX_PRESSURE - MIN_PRESSURE)) * 100

/** Keyboard keys belong to driving, not to the last touched control. */
const release = (e: { currentTarget: HTMLElement }) => e.currentTarget.blur()

/**
 * Target tire pressure of the active vehicle: free slider plus ground presets. The actual
 * pressure, and its grip and rolling drag next to road pressure, are polled from the physics.
 */
export const TirePressurePanel = () => {
  const t = useT()
  const target = useVehicleStore((s) => s.vehicles[s.active].tirePressure)
  const setTirePressure = useVehicleStore((s) => s.setTirePressure)
  const actualRef = useRef<HTMLSpanElement>(null)
  const stateRef = useRef<HTMLSpanElement>(null)
  const gripRef = useRef<HTMLSpanElement>(null)
  const dragRef = useRef<HTMLSpanElement>(null)

  usePolling(() => {
    const p = vehicleTelemetry.tirePressure
    const fx = tireEffect(p)
    if (actualRef.current) actualRef.current.textContent = p.toFixed(2)
    if (stateRef.current) {
      const gap = target - p
      stateRef.current.textContent = Math.abs(gap) < SETTLED ? '' : gap > 0 ? t('tires.inflating') : t('tires.deflating')
    }
    const grip = Math.round((fx.grip / ROAD.grip - 1) * 100)
    if (gripRef.current) gripRef.current.textContent = `${grip >= 0 ? '+' : ''}${grip}%`
    if (dragRef.current) dragRef.current.textContent = `×${(1 + fx.rolling / ROAD_ROLLING).toFixed(1)}`
  }, true)

  return (
    <HudPanel title={t('tires.title')} className="tires">
      <div className="tires__readout">
        <span>
          <span ref={actualRef} className="tires__value">
            {target.toFixed(2)}
          </span>{' '}
          bar
        </span>
        <span ref={stateRef} className="tires__state" />
      </div>
      <div className="tires__slider">
        <input
          type="range"
          min={MIN_PRESSURE}
          max={MAX_PRESSURE}
          step={STEP}
          value={target}
          aria-label={t('tires.aria')}
          onChange={(e) => setTirePressure(Number(e.currentTarget.value))}
          onPointerUp={release}
        />
        <div className="tires__ticks" aria-hidden>
          {PRESSURE_PRESETS.map((p) => (
            <span key={p.label} style={{ left: `${percentOf(p.pressure)}%` }} />
          ))}
        </div>
      </div>
      <div className="tires__presets">
        {PRESSURE_PRESETS.map((p) => (
          <button
            key={p.label}
            className={`tires__preset ${Math.abs(target - p.pressure) < STEP / 2 ? 'is-on' : ''}`}
            title={`${PRESET_KEYS[p.label] ? t(PRESET_KEYS[p.label]!.hint) : p.hint} (${p.pressure.toFixed(1)} bar)`}
            onClick={(e) => {
              setTirePressure(p.pressure)
              release(e)
            }}
          >
            {PRESET_KEYS[p.label] ? t(PRESET_KEYS[p.label]!.label) : p.label}
          </button>
        ))}
      </div>
      <div className="tires__effects" title={t('tires.compare')}>
        <span>
          {t('tires.grip')} <span ref={gripRef}>+0%</span>
        </span>
        <span>
          {t('tires.drag')} <span ref={dragRef}>×1.0</span>
        </span>
      </div>
    </HudPanel>
  )
}
