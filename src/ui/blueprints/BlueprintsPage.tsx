import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { GAME_PATH } from '@/app/routes'
import { BLUEPRINT_LAYERS, buildBlueprint, trailerTraits, vehicleTraits, type BlueprintLayer } from '@/game/blueprint'
import { TRAILER_IDS, TRAILERS } from '@/game/trailer'
import { VEHICLE_IDS, VEHICLES } from '@/game/vehicle'
import { LANGS, useLangStore, useT } from '@/i18n'
// Applies the stored theme on import, before the first render.
import { THEMES, useThemeStore } from '@/state/themeStorage'
import { BlueprintSheet, type SheetItem } from './BlueprintSheet'
import { buildFilterGroups, matches, sortItems, togglePill, type KindFilter, type Selection, type SortDir, type SortKey } from './filters'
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
const GRID_MODES: GridMode[] = ['off', 'm', 'sub']
const SORTS: SortKey[] = ['fleet', 'mass', 'length']

/** Blueprint page: a fixed header, filter pills, then a sheet per vehicle and trailer; the legend floats bottom-right. */
export const BlueprintsPage = () => {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const setLang = useLangStore((s) => s.setLang)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const [kind, setKind] = useState<KindFilter>('all')
  const [selection, setSelection] = useState<Selection>({})
  const [cumulative, setCumulative] = useState(false)
  const [sort, setSort] = useState<SortKey>('fleet')
  const [dir, setDir] = useState<SortDir>('asc')
  const [grid, setGrid] = useState<GridMode>('m')
  const [dimmed, setDimmed] = useState<ReadonlySet<BlueprintLayer>>(() => new Set())

  const shown = useMemo(() => sortItems(FLEET.filter((v) => matches(GROUPS, selection, kind, v.traits)), sort, dir), [selection, kind, sort, dir])
  const css = useMemo(() => layerCss(dimmed), [dimmed])

  const onPill = useCallback((group: string, option: string) => setSelection((s) => togglePill(s, group, option, cumulative)), [cumulative])
  const onCumulative = () => {
    // Back to single picks: keep the first one only.
    if (cumulative)
      setSelection((s) => {
        const first = Object.entries(s).find(([, p]) => p.length > 0)
        return first ? { [first[0]]: [first[1][0]!] } : {}
      })
    setCumulative(!cumulative)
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
  const anySelected = Object.values(selection).some((p) => p.length > 0)
  const groups = GROUPS.filter((g) => kind === 'all' || g.scope === kind)

  return (
    <div className="bp-page">
      <style>{css}</style>
      <header className="bp-top">
        <h1>{t('bp.title')}</h1>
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
          <label className="bp-switch">
            <input type="checkbox" role="switch" checked={cumulative} onChange={onCumulative} />
            <span className="bp-switch__track" aria-hidden />
            {t('bp.cumulative')}
          </label>
          {anySelected && (
            <button type="button" className="bp-clear" onClick={() => setSelection({})}>
              {t('bp.clear')}
            </button>
          )}
        </div>
        <hr className="bp-sep" />
        {groups.map((g, i) => (
          <Fragment key={g.id}>
            {/* Vehicle groups, then trailer groups. */}
            {i > 0 && g.scope !== groups[i - 1]!.scope && <hr className="bp-sep" />}
            <div className="bp-filters__row" role="group" aria-label={t(g.label)}>
              <span className="bp-filters__label">{t(g.label)}</span>
              {g.options.map((o) => {
                const on = selection[g.id]?.includes(o.id) ?? false
                return (
                  <button key={o.id} type="button" aria-pressed={on} className={`bp-pill${on ? ' is-on' : ''}`} onClick={() => onPill(g.id, o.id)}>
                    {t(o.label, o.params)}
                  </button>
                )
              })}
            </div>
          </Fragment>
        ))}
      </nav>
      <hr className="bp-sep bp-sep--page" />
      <main className="bp-main">
        <p className="bp-subtitle">
          {t('bp.subtitle')} · {t('bp.count', { shown: shown.length, total: FLEET.length })}
        </p>
        {shown.length === 0 && <p className="bp-empty">{t('bp.none')}</p>}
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
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (v: T) => void
  text: (v: T) => string
}) => (
  <div className="bp-seg" role="group" aria-label={label || undefined}>
    {label && <span className="bp-seg__label">{label}</span>}
    {options.map((o) => (
      <button key={o} type="button" aria-pressed={o === value} className={o === value ? 'is-on' : undefined} onClick={() => onChange(o)}>
        {text(o)}
      </button>
    ))}
  </div>
)
