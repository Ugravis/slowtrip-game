import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GARAGE_PUMP_RATE } from '@/game/garage'
import { MAX_PRESSURE, MIN_PRESSURE, PRESSURE_PRESETS, type VehicleUnitId } from '@/game/vehicle'
import { useT } from '@/i18n'
import { garageView } from '@/state/garageStore'
import { useVehicleStore, vehicleDamage, vehicleFuel } from '@/state/vehicleStore'
import { PRESET_KEYS } from '@/ui/hud/TirePressurePanel'

const PRESSURE_STEP = 0.1
/** The slider's step, as in the game. */
const SLIDER_STEP = 0.05
/** Longest step of the hose, in seconds: a stalled frame must not pour a tankful. */
const MAX_FILL_DT = 0.1

const percentOf = (bar: number): number => ((bar - MIN_PRESSURE) / (MAX_PRESSURE - MIN_PRESSURE)) * 100

const Tile = ({ label, state, children }: { label: string; state: string; children: ReactNode }) => (
  <div className="garage__tile">
    <div className="garage__tile-text">
      <span className="garage__tile-label">{label}</span>
      <span className="garage__tile-state">{state}</span>
    </div>
    <div className="garage__tile-actions">{children}</div>
  </div>
)

/** Fuel: the hose runs while the button is held, at the pump's rate, until the tank is full. */
const FuelTile = ({ vehicle }: { vehicle: VehicleUnitId }) => {
  const t = useT()
  const tank = vehicleFuel[vehicle]
  const [level, setLevel] = useState(tank.level)
  const [filling, setFilling] = useState(false)
  const frame = useRef(0)

  const stop = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    setFilling(false)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const start = () => {
    if (tank.full || frame.current) return
    setFilling(true)
    let last = performance.now()
    const tick = (now: number) => {
      tank.refill(GARAGE_PUMP_RATE, Math.min((now - last) / 1000, MAX_FILL_DT))
      last = now
      setLevel(tank.level)
      // The tank's gauge in the showroom.
      garageView.invalidate()
      if (tank.full) return stop()
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  return (
    <Tile label={t('garage.section.fuel')} state={t('garage.fuel.level', { liters: Math.round(level), capacity: tank.spec.capacity })}>
      <button
        className={`garage__button garage__button--hold ${filling ? 'is-on' : ''}`}
        disabled={tank.full && !filling}
        title={t('garage.fuel.hold')}
        onPointerDown={(e) => {
          // Held on touch too: the finger may slide off and come back, the press still owns the hose.
          e.currentTarget.setPointerCapture(e.pointerId)
          start()
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(e) => {
          if (e.key !== ' ' && e.key !== 'Enter') return
          e.preventDefault()
          start()
        }}
        onKeyUp={stop}
        onBlur={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        {tank.full && !filling ? t('garage.fuel.full') : filling ? t('garage.fuel.filling') : t('garage.fuel.fill')}
      </button>
    </Tile>
  )
}

/** Repair: one press restores the vehicle, as at the repair shop. */
const RepairTile = ({ vehicle }: { vehicle: VehicleUnitId }) => {
  const t = useT()
  const damage = vehicleDamage[vehicle]
  const [level, setLevel] = useState(damage.level)
  const repair = () => {
    damage.repair()
    setLevel(damage.level)
    garageView.invalidate()
  }
  return (
    <Tile label={t('garage.section.repair')} state={level > 0 ? t('garage.repair.level', { pct: Math.round(level * 100) }) : t('garage.repair.none')}>
      <button className="garage__button" disabled={level <= 0} onClick={repair}>
        {t('garage.repair.button')}
      </button>
    </Tile>
  )
}

/** Over the pressure tile: the game's slider (a tick at each ground preset) and its presets. */
const PressurePopup = ({ target, set, onClose }: { target: number; set: (bar: number) => void; onClose: () => void }) => {
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Escape and a press elsewhere close it; Escape goes no further (it would leave the garage).
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.stopImmediatePropagation()
      onClose()
    }
    const onDown = (e: PointerEvent) => {
      if (!box.current?.parentElement?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [onClose])
  return (
    <div ref={box} className="garage__popup" role="dialog" aria-label={t('garage.tires.settings')}>
      <div className="garage__popup-head">
        <span>{t('garage.tires.settings')}</span>
        <span className="garage__popup-value">{target.toFixed(2)} bar</span>
      </div>
      <div className="garage__slider">
        <input
          type="range"
          min={MIN_PRESSURE}
          max={MAX_PRESSURE}
          step={SLIDER_STEP}
          value={target}
          aria-label={t('tires.aria')}
          onChange={(e) => set(Number(e.currentTarget.value))}
        />
        <div className="garage__ticks" aria-hidden>
          {PRESSURE_PRESETS.map((p) => (
            <span key={p.label} style={{ left: `${percentOf(p.pressure)}%` }} />
          ))}
        </div>
      </div>
      <div className="garage__chips">
        {PRESSURE_PRESETS.map((p) => {
          const keys = PRESET_KEYS[p.label]
          return (
            <button
              key={p.label}
              className={`garage__chip garage__chip--small ${Math.abs(target - p.pressure) < SLIDER_STEP / 2 ? 'is-on' : ''}`}
              title={`${keys ? t(keys.hint) : p.hint} (${p.pressure.toFixed(1)} bar)`}
              onClick={() => set(p.pressure)}
            >
              {keys ? t(keys.label) : p.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Tire pressure target: −/+ for a quick step, the settings for the slider and presets. The tires reach it once back on the road. */
const PressureTile = () => {
  const t = useT()
  const target = useVehicleStore((s) => s.vehicles[s.active].tirePressure)
  const setTirePressure = useVehicleStore((s) => s.setTirePressure)
  const [open, setOpen] = useState(false)
  const close = useRef(() => setOpen(false)).current
  const set = (bar: number) => setTirePressure(Math.round(Math.min(MAX_PRESSURE, Math.max(MIN_PRESSURE, bar)) * 100) / 100)
  return (
    <Tile label={t('garage.section.tires')} state={`${target.toFixed(2)} bar`}>
      <button className="garage__button garage__button--square" disabled={target <= MIN_PRESSURE} onClick={() => set(target - PRESSURE_STEP)} aria-label={t('garage.tires.down')}>
        −
      </button>
      <button className="garage__button garage__button--square" disabled={target >= MAX_PRESSURE} onClick={() => set(target + PRESSURE_STEP)} aria-label={t('garage.tires.up')}>
        +
      </button>
      {/* The popup stands centered over this button. */}
      <span className="garage__popup-anchor">
        <button
          className={`garage__button garage__button--square ${open ? 'is-on' : ''}`}
          aria-expanded={open}
          aria-label={t('garage.tires.settings')}
          title={t('garage.tires.settings')}
          onClick={() => setOpen((o) => !o)}
        >
          <SlidersHorizontal size={14} aria-hidden />
        </button>
        {open && <PressurePopup target={target} set={set} onClose={close} />}
      </span>
    </Tile>
  )
}

/** Services, applied at once (Exit does not undo them): state at a glance, a quick button each. */
export const GarageService = ({ vehicle }: { vehicle: VehicleUnitId }) => (
  <div className="garage__service">
    <FuelTile vehicle={vehicle} />
    <RepairTile vehicle={vehicle} />
    <PressureTile />
  </div>
)
