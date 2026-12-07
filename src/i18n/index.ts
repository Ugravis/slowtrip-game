import { create } from 'zustand'
import { useCallback } from 'react'
import { TRAILER_UNITS, trailerModelOf, trailerNumber, type TrailerUnitId } from '@/game/trailer'
import { modelOf, unitNumber, type VehicleId, type VehicleUnitId } from '@/game/vehicle'
import { en, fr, type MessageKey } from './messages'

export type { MessageKey } from './messages'
export type Lang = 'fr' | 'en'
export const LANGS: readonly Lang[] = ['fr', 'en']

const KEY = 'slow-trip:lang'
const TABLES: Record<Lang, Record<MessageKey, string>> = { fr, en }

const loadLang = (): Lang => {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'fr'
  } catch {
    return 'fr'
  }
}

/** UI language, French by default, kept across reloads. */
export const useLangStore = create<{ lang: Lang; setLang: (lang: Lang) => void }>()((set) => ({
  lang: loadLang(),
  setLang: (lang) => set({ lang }),
}))

const applyLang = (lang: Lang): void => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // Not persisted: the choice only lives for this session.
  }
}
applyLang(useLangStore.getState().lang)
useLangStore.subscribe((s, prev) => {
  if (s.lang !== prev.lang) applyLang(s.lang)
})

export type Params = Record<string, string | number>

/** Message in `lang`, with `{name}` placeholders filled from `params`. */
export const translate = (lang: Lang, key: MessageKey, params?: Params): string => {
  const text = TABLES[lang][key]
  return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : text
}

export type Translate = (key: MessageKey, params?: Params) => string

/** Translator for the current language; components re-render when it changes. */
export const useT = (): Translate => {
  const lang = useLangStore((s) => s.lang)
  return useCallback((key, params) => translate(lang, key, params), [lang])
}

export const vehicleName = (lang: Lang, id: VehicleId): string => translate(lang, `vehicle.${id}`)

/** A vehicle on the map: its model's name, numbered ("Pick-up 2") when `fleet` holds another of that model. */
export const unitName = (lang: Lang, unit: VehicleUnitId, fleet: readonly VehicleUnitId[]): string => {
  const model = modelOf(unit)
  const name = vehicleName(lang, model)
  return fleet.some((u) => u !== unit && modelOf(u) === model) ? `${name} ${unitNumber(unit)}` : name
}

/** A trailer on the map: its model's name, numbered when the map holds another of that model. */
export const trailerName = (lang: Lang, unit: TrailerUnitId): string => {
  const model = trailerModelOf(unit)
  const name = translate(lang, `trailer.${model}`)
  return TRAILER_UNITS.some((u) => u !== unit && trailerModelOf(u) === model) ? `${name} ${trailerNumber(unit)}` : name
}
