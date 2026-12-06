import { Car, CarFront, Droplet, Forklift, HardHat, Mountain, Package, Search, Shield, Sofa, Tractor, Trash2, Truck, Van, type LucideIcon } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { GAME_PATH } from '@/app/routes'
import { BLUEPRINT_LAYERS, buildBlueprint, trailerTraits, vehicleTraits, type BlueprintLayer } from '@/game/blueprint'
import { TRAILER_IDS, TRAILERS } from '@/game/trailer'
import { VEHICLE_IDS, VEHICLES } from '@/game/vehicle'
import { LANGS, useLangStore, useT } from '@/i18n'
// Applies the stored theme on import, before the first render.
import { THEMES, useThemeStore } from '@/state/themeStorage'
import { BlueprintSheet, itemName, type SheetItem } from './BlueprintSheet'
import { buildFilterGroups, dropPill, matches, sortItems, togglePill, type KindFilter, type MatchMode, type Selection, type SortDir, type SortKey } from './filters'
import { LegendPanel } from './LegendPanel'
import { layerCss } from './layerStyle'
import type { GridMode } from './OrthoView'
import './blueprints.css'

/** Every vehicle then every trailer, drawn once: the configs are fixed for the page's life. */
const FLEET: SheetItem[] = [
  ...VEHICLE_IDS.map((id): SheetItem => {
    const def = VEHICLES[id]
    const blueprint = buildBlueprint(def)
    return { kind: 'vehicle', id, def, blueprint, traits: vehicleTraits(def), length: blueprint.max.z - blueprint.min.z }
  }),
  ...TRAILER_IDS.map((id): SheetItem => {
    const def = TRAILERS[id]
    const blueprint = buildBlueprint(def)
    return { kind: 'trailer', id, def, blueprint, traits: trailerTraits(def), length: blueprint.max.z - blueprint.min.z }
  }),
]
const GROUPS = buildFilterGroups(FLEET.map((v) => v.traits))
const KINDS: KindFilter[] = ['all', 'vehicle', 'trailer']
/** The rows shown for each kind: only the pills some item of that kind has. */
const GROUPS_SHOWN: Record<KindFilter, typeof GROUPS> = {
  all: GROUPS,
  vehicle: buildFilterGroups(FLEET.filter((v) => v.kind === 'vehicle').map((v) => v.traits)),
  trailer: buildFilterGroups(FLEET.filter((v) => v.kind === 'trailer').map((v) => v.traits)),
}
/** Icons of the category and use pills, by group then pill id. */
const PILL_ICONS: Record<string, Record<string, LucideIcon>> = {
  category: { car: Car, offroad: Mountain, van: Van, truck: Truck, tracked: Tractor, articulated: Forklift },
  use: { work: HardHat, military: Shield, goods: Package, vehicles: CarFront, liquid: Droplet, fitout: Sofa },
}
const GRID_MODES: GridMode[] = ['off', 'm', 'sub']
const SORTS: SortKey[] = ['fleet', 'mass', 'length']
const MATCH_MODES: MatchMode[] = ['single', 'any', 'all']
/** The row a separator follows: what the item is above it, how it is built below. */
const SPLIT_AFTER = 'use'

/** Lower case, accents off: "Pelleteuse" finds "pelleteuse", "chenille" finds "Chenillés". */
const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Blueprint page: a fixed header, filter pills, then a sheet per vehicle and trailer; the legend floats bottom-right. */
export const BlueprintsPage = () => {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const [kind, setKind] = useState<KindFilter>('all')
  const [selection, setSelection] = useState<Selection>({})
  const [excluded, setExcluded] = useState<Selection>({})
  const [mode, setMode] = useState<MatchMode>('any')
  const [excluding, setExcluding] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('fleet')
  const [dir, setDir] = useState<SortDir>('asc')
  const [grid, setGrid] = useState<GridMode>('m')
  const [dimmed, setDimmed] = useState<ReadonlySet<BlueprintLayer>>(() => new Set())

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean)
    const found = (v: SheetItem) => {
      const text = fold(`${itemName(v, lang)} ${v.id} ${v.kind === 'vehicle' ? v.traits.formula : ''}`)
      return words.every((w) => text.includes(w))
    }
    return sortItems(FLEET.filter((v) => matches(GROUPS, selection, excluded, mode, kind, v.traits) && found(v)), sort, dir)
  }, [selection, excluded, mode, kind, query, lang, sort, dir])
  const css = useMemo(() => layerCss(dimmed), [dimmed])

  // Excluding: the pill turns red (cumulative), else it is picked as the mode says; never both.
  const onPill = useCallback(
    (group: string, option: string) => {
      if (excluding) {
        setExcluded((s) => togglePill(s, group, option, true))
        setSelection((s) => dropPill(s, group, option))
      } else {
        setSelection((s) => togglePill(s, group, option, mode !== 'single'))
        setExcluded((s) => dropPill(s, group, option))
      }
    },
    [excluding, mode],
  )
  const onMode = (next: MatchMode) => {
    // Down to single picks: keep the first one only, no exclusions.
    if (next === 'single') {
      setSelection((s) => {
        const first = Object.entries(s).find(([, p]) => p.length > 0)
        return first ? { [first[0]]: [first[1][0]!] } : {}
      })
      setExcluded({})
      setExcluding(false)
    }
    setMode(next)
  }
  const toggleLayers = useCallback((layers: readonly BlueprintLayer[], show: boolean) => {
    setDimmed((d) => {
      const next = new Set(d)
      for (const l of layers) {
        if (show) next.delete(l)
        else next.add(l)
      }
      return next
    })
  }, [])
  const showOnly = useCallback((layers: readonly BlueprintLayer[]) => setDimmed(new Set(BLUEPRINT_LAYERS.filter((l) => !layers.includes(l)))), [])
  useEffect(() => {
    document.title = `Slow Trip · ${t('bp.title')}`
  }, [t])
  const anySelected = [selection, excluded].some((sel) => Object.values(sel).some((p) => p.length > 0))
  const anyIncluded = Object.values(selection).some((p) => p.length > 0)
  const groups = GROUPS_SHOWN[kind]

  return (
    <div className="bp-page">
      <style>{css}</style>
      <header className="bp-top">
        <h1>{t('bp.title')}</h1>
        <label className="bp-search">
          <Search size={14} aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('bp.search')} aria-label={t('bp.search')} />
        </label>
        <div className="bp-top__tools">
          <Segmented label={t('bp.grid')} options={GRID_MODES} value={grid} onChange={setGrid} text={(g) => t(`bp.grid.${g}`)} />
          <div className="bp-seg-pair">
            <Segmented label={t('bp.sort')} options={SORTS} value={sort} onChange={setSort} text={(s) => t(`bp.sort.${s}`)} />
            <button type="button" className="bp-dir" onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))} title={t(`bp.sort.${dir}`)} aria-label={t(`bp.sort.${dir}`)}>
              {dir === 'asc' ? '↑' : '↓'}
            </button>
          </div>
          <Segmented label="" options={LANGS} value={lang} onChange={setLang} text={(l) => l.toUpperCase()} />
          <Segmented label="" options={THEMES} value={theme} onChange={setTheme} text={(th) => t(`bp.theme.${th}`)} />
        </div>
        <a className="bp-back" href={GAME_PATH}>
          {t('bp.back')}
        </a>
      </header>
      <nav className="bp-filters" aria-label={t('bp.filters')}>
        <div className="bp-filters__row">
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={`bp-pill${kind === k ? ' is-on' : ''}`} onClick={() => setKind(k)}>
              {t(`bp.kind.${k}`)}
            </button>
          ))}
          <span className="bp-filters__gap" />
          <Segmented label={t('bp.match')} options={MATCH_MODES} value={mode} onChange={onMode} text={(m) => t(`bp.match.${m}`)} hint={(m) => t(`bp.match.${m}.hint`)} />
          <label className={`bp-switch bp-switch--exclude${mode === 'single' ? ' is-disabled' : ''}`} title={t('bp.exclude.hint')}>
            <input type="checkbox" role="switch" checked={excluding} disabled={mode === 'single'} onChange={() => setExcluding(!excluding)} />
            <span className="bp-switch__track" aria-hidden />
            {t('bp.exclude')}
          </label>
          {anySelected && (
            <button
              type="button"
              className="bp-clear"
              onClick={() => {
                setSelection({})
                setExcluded({})
              }}
              title={t('bp.clear')}
              aria-label={t('bp.clear')}
            >
              <Trash2 size={16} aria-hidden />
            </button>
          )}
        </div>
        <hr className="bp-sep" />
        {groups.map((g, i) => (
          <Fragment key={g.id}>
            <div className="bp-filters__row" role="group" aria-label={t(g.label)}>
              <span className="bp-filters__label">{t(g.label)}</span>
              {g.options.map((o) => {
                const on = selection[g.id]?.includes(o.id) ?? false
                const off = excluded[g.id]?.includes(o.id) ?? false
                const Icon = PILL_ICONS[g.id]?.[o.id]
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on || off}
                    className={`bp-pill${on ? ' is-on' : ''}${off ? ' is-off' : ''}`}
                    title={off ? t('bp.excluded') : undefined}
                    onClick={() => onPill(g.id, o.id)}
                  >
                    {Icon && <Icon className="bp-pill__icon" size={14} aria-hidden />}
                    {t(o.label, o.params)}
                  </button>
                )
              })}
            </div>
            {g.id === SPLIT_AFTER && i < groups.length - 1 && <hr className="bp-sep" />}
          </Fragment>
        ))}
      </nav>
      <hr className="bp-sep bp-sep--page" />
      <main className="bp-main">
        <p className="bp-subtitle">
          {t('bp.subtitle')} · {t('bp.count', { shown: shown.length, total: FLEET.length })}
        </p>
        {shown.length === 0 && <p className="bp-empty">{t(mode === 'all' && anyIncluded ? 'bp.none.all' : 'bp.none')}</p>}
        {shown.map((item) => (
          <BlueprintSheet key={`${item.kind}-${item.id}`} item={item} grid={grid} />
        ))}
      </main>
      <LegendPanel dimmed={dimmed} onToggle={toggleLayers} onShow={showOnly} />
    </div>
  )
}

const Segmented = <T extends string>({
  label,
  options,
  value,
  onChange,
  text,
  hint,
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (v: T) => void
  text: (v: T) => string
  /** Tooltip per option. */
  hint?: (v: T) => string
}) => (
  <div className="bp-seg" role="group" aria-label={label || undefined}>
    {label && <span className="bp-seg__label">{label}</span>}
    {options.map((o) => (
      <button key={o} type="button" aria-pressed={o === value} className={o === value ? 'is-on' : undefined} title={hint?.(o)} onClick={() => onChange(o)}>
        {text(o)}
      </button>
    ))}
  </div>
)
