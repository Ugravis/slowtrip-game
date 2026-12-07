import { create } from 'zustand'
import { CYCLE_MINUTES, SEASONS, type Season } from '@/game/climate'

const KEY = 'slow-trip:climate'

interface Saved {
  season: Season
  cycleMinutes: number
  paused: boolean
  hour: number
}

const load = (): Saved => {
  const saved: Saved = { season: 'summer', cycleMinutes: CYCLE_MINUTES.default, paused: false, hour: 10 }
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    if (stored.season && SEASONS.includes(stored.season)) saved.season = stored.season
    if (Number.isFinite(stored.cycleMinutes)) saved.cycleMinutes = stored.cycleMinutes!
    if (typeof stored.paused === 'boolean') saved.paused = stored.paused
    if (Number.isFinite(stored.hour)) saved.hour = stored.hour!
  } catch {
    // Storage unavailable or unreadable: the defaults.
  }
  return saved
}

const { hour, ...settings } = load()

/** The hour of the day (0 to 24). Outside the store: it changes every frame, the HUD polls it. */
export const climateClock = { hour }

export const useClimateStore = create<Omit<Saved, 'hour'>>()(() => settings)

const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...useClimateStore.getState(), hour: climateClock.hour }))
  } catch {
    // Not persisted: the choice only lives for this session.
  }
}

useClimateStore.subscribe(save)
if (typeof window !== 'undefined') window.addEventListener('pagehide', save)

/** Saved with the rest on leaving the page: dragging the slider writes nothing. */
export const setHour = (value: number): void => {
  climateClock.hour = value
}
