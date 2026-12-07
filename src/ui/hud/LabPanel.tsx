import { useEffect, useState, type SyntheticEvent } from 'react'
import { useNames } from '@/ui/useNames'
import { useT, type MessageKey } from '@/i18n'
import {
  LAB_LIMITS,
  LAB_MAX_HEIGHT,
  LAB_OBSTACLE_KINDS,
  LAB_SIDES,
  effectivePitch,
  usesLength,
  type LabConfig,
  type LabNumericParam,
  type LabObstacleKind,
} from '@/game/world/lab'
import { VEHICLE_UNITS, type VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useLabStore } from '@/state/labStore'
import { useVehicleStore } from '@/state/vehicleStore'
import './LabPanel.css'

/** Keyboard driving ignores focused controls: give the focus back once a control is used. */
const release = (e: SyntheticEvent<HTMLElement>) => e.currentTarget.blur()

/** The lab's spawn is the start of the track: a respawn also starts a new run. */
const toStart = () => useDebugStore.getState().requestRespawn()

/** Applies a change, then sends the vehicle back to the start: the track under it may have moved. */
const apply = (patch: Partial<LabConfig>) => {
  useLabStore.getState().setConfig(patch)
  toStart()
}

const HEIGHT_LABEL: Partial<Record<LabObstacleKind, MessageKey>> = {
  log: 'lab.height.log',
  rock: 'lab.height.rock',
  ditch: 'lab.height.ditch',
  trench: 'lab.height.trench',
}
const LENGTH_LABEL: Partial<Record<LabObstacleKind, MessageKey>> = {
  step: 'lab.length.step',
  wave: 'lab.length.wave',
  mogul: 'lab.length.mogul',
  rock: 'lab.length.rock',
  ramp: 'lab.length.ramp',
  ditch: 'lab.length.ditch',
  trench: 'lab.length.trench',
}

const format = (param: LabNumericParam, v: number): string =>
  param === 'height'
    ? `${Math.round(v * 100)} cm`
    : param === 'sizeGrowth'
      ? `+${Number((v * 100).toFixed(1))} cm`
      : param === 'growth'
        ? `+${v.toFixed(1)} m`
        : `${Number(v.toFixed(1))} m`

interface SliderProps {
  param: LabNumericParam
  label: string
  value: number
  /** Shown instead of the value when the track uses another one. */
  shown?: string
  hint?: string
}

/** Range input that rebuilds the track only once released: every step would re-teleport the vehicle. */
const Slider = ({ param, label, value, shown, hint }: SliderProps) => {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const { min, max, step } = LAB_LIMITS[param]
  const commit = (e: SyntheticEvent<HTMLInputElement>) => {
    const v = Number(e.currentTarget.value)
    if (v !== value) apply({ [param]: v })
  }
  return (
    <label className="lab-panel__row" title={hint}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={(e) => {
          commit(e)
          release(e)
        }}
        onKeyUp={commit}
      />
      <output>{draft === value && shown ? shown : format(param, draft)}</output>
    </label>
  )
}

/**
 * Lab map controls, top-center: the vehicle, the obstacle, the side it covers,
 * its sizes and spacing (folded away by default), back to the start of the track.
 */
export const LabPanel = () => {
  const t = useT()
  const names = useNames()
  const config = useLabStore((s) => s.config)
  const active = useVehicleStore((s) => s.active)
  const [open, setOpen] = useState(false)
  const pitch = effectivePitch(config)
  const raised = pitch > config.pitch

  return (
    <div className="lab-panel">
      <div className="lab-panel__bar">
        <select
          className="lab-panel__control"
          aria-label={t('lab.vehicle')}
          value={active}
          onChange={(e) => {
            useVehicleStore.getState().setActive(e.target.value as VehicleUnitId)
            release(e)
          }}
        >
          {VEHICLE_UNITS.map((id) => (
            <option key={id} value={id}>
              {names.vehicle(id)}
            </option>
          ))}
        </select>
        <select
          className="lab-panel__control"
          aria-label={t('lab.obstacle')}
          value={config.kind}
          onChange={(e) => {
            apply({ kind: e.target.value as LabObstacleKind })
            release(e)
          }}
        >
          {LAB_OBSTACLE_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`lab.kind.${k}`)}
            </option>
          ))}
        </select>
        <select
          className="lab-panel__control"
          aria-label={t('lab.side')}
          value={config.side}
          onChange={(e) => {
            apply({ side: e.target.value as LabConfig['side'] })
            release(e)
          }}
        >
          {LAB_SIDES.map((s) => (
            <option key={s} value={s}>
              {t(`lab.side.${s}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="lab-panel__control"
          aria-expanded={open}
          title={t('lab.settingsHint')}
          onClick={(e) => {
            setOpen((o) => !o)
            release(e)
          }}
        >
          {t('lab.settings')}
        </button>
        <button
          type="button"
          className="lab-panel__control"
          title={t('lab.startHint')}
          onClick={(e) => {
            toStart()
            release(e)
          }}
        >
          {t('lab.start')}
        </button>
      </div>
      {open && (
        <div className="lab-panel__settings">
          <Slider param="height" label={t(HEIGHT_LABEL[config.kind] ?? 'lab.height')} value={config.height} />
          {usesLength(config.kind) && (
            <Slider param="length" label={t(LENGTH_LABEL[config.kind] ?? 'lab.length')} value={config.length} />
          )}
          <Slider
            param="pitch"
            label={t('lab.pitch')}
            value={config.pitch}
            shown={raised ? `${pitch.toFixed(1)} m*` : undefined}
            hint={raised ? t('lab.pitchHint', { pitch: pitch.toFixed(1) }) : undefined}
          />
          <Slider param="growth" label={t('lab.growth')} value={config.growth} hint={t('lab.growthHint')} />
          <Slider param="sizeGrowth" label={t('lab.sizeGrowth')} value={config.sizeGrowth} hint={t('lab.sizeGrowthHint', { max: LAB_MAX_HEIGHT * 100 })} />
        </div>
      )}
    </div>
  )
}
