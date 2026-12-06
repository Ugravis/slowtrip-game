import { useEffect, useRef, useState } from 'react'
import type { BlueprintLayer } from '@/game/blueprint'
import { useT } from '@/i18n'
import { LAYER_STYLES, LEGEND_GROUPS, PRESETS, type LayerMark } from './layerStyle'

/** The layer's mark in miniature, styled by its `bp-l-<layer>` class like the drawings. */
const Swatch = ({ layer, mark }: { layer: BlueprintLayer; mark: LayerMark }) => (
  <svg className={`bp-swatch bp-l bp-l-${layer}`} viewBox="0 0 22 12" aria-hidden>
    {(mark === 'solid' || mark === 'outline' || mark === 'dashed') && <rect x={1} y={1} width={20} height={10} rx={1} />}
    {mark === 'marker' && (
      <g className="bp-point">
        <circle cx={11} cy={6} r={3.5} />
        <path d="M4 6H18M11 0V12" />
      </g>
    )}
    {mark === 'dot' && <circle className="bp-dot" cx={11} cy={6} r={4.5} />}
    {mark === 'spring' && <path className="bp-spring" d="M1 6L3.5 2L6 10L8.5 2L11 10L13.5 2L16 10L18.5 2L21 6" />}
    {mark === 'rod' && <line className="bp-rod" x1={2} y1={6} x2={20} y2={6} strokeWidth={3} />}
    {mark === 'belt' && <rect className="bp-belt-swatch" x={1.5} y={1.5} width={19} height={9} rx={4.5} />}
    {mark === 'wheel' && (
      <g>
        <circle cx={11} cy={6} r={5.2} />
        <circle className="bp-rim" cx={11} cy={6} r={3.2} />
      </g>
    )}
  </svg>
)

const OPEN_KEY = 'slow-trip:blueprint-legend-open'

/** The legend's last state on the blueprint page, else unfolded on wide screens only. */
const loadOpen = (): boolean => {
  try {
    const stored = localStorage.getItem(OPEN_KEY)
    if (stored !== null) return stored === '1'
  } catch {
    // No storage: the default below.
  }
  return typeof window === 'undefined' || !window.matchMedia('(max-width: 640px)').matches
}

const saveOpen = (open: boolean): void => {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0')
  } catch {
    // Not persisted: the state only lives for this session.
  }
}

/** Checkbox that shows "some" as indeterminate. */
const GroupBox = ({ checked, mixed, onChange }: { checked: boolean; mixed: boolean; onChange: () => void }) => {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed
  }, [mixed])
  return <input ref={ref} type="checkbox" checked={checked} onChange={onChange} />
}

/**
 * Fixed bottom-right legend: presets, then a section per kind of part, each with its own checkbox, and a
 * checkbox per layer. Unchecked layers fade out of the drawings. Folds to its title bar.
 */
export const LegendPanel = ({
  dimmed,
  onToggle,
  onShow,
  startOpen,
}: {
  dimmed: ReadonlySet<BlueprintLayer>
  onToggle: (layers: readonly BlueprintLayer[], show: boolean) => void
  /** Shows exactly these layers. */
  onShow: (layers: readonly BlueprintLayer[]) => void
  /** Opens unfolded or folded, not remembered; by default as last left on the blueprint page. */
  startOpen?: boolean
}) => {
  const t = useT()
  const [open, setOpen] = useState(() => startOpen ?? loadOpen())
  const toggle = () => {
    if (startOpen === undefined) saveOpen(!open)
    setOpen(!open)
  }
  const body = useRef<HTMLDivElement>(null)
  // Opens scrolled to the top: the presets first.
  useEffect(() => {
    if (open && body.current) body.current.scrollTop = 0
  }, [open])
  return (
    <aside className={`bp-legend${open ? ' is-open' : ''}`}>
      <button type="button" className="bp-legend__head" aria-expanded={open} onClick={toggle}>
        <span>{t('bp.legend')}</span>
        <span aria-hidden>{open ? '▾' : '▴'}</span>
      </button>
      {open && (
        <div ref={body} className="bp-legend__body">
          <div className="bp-legend__presets">
            {PRESETS.map((p) => {
              const on = p.layers.length === LAYER_COUNT - dimmed.size && p.layers.every((l) => !dimmed.has(l))
              return (
                <button key={p.id} type="button" className={`bp-pill${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => onShow(p.layers)}>
                  {t(p.label)}
                </button>
              )
            })}
          </div>
          {LEGEND_GROUPS.map((g) => {
            const shown = g.layers.filter((l) => !dimmed.has(l)).length
            return (
              <fieldset key={g.id} className="bp-legend__group">
                <legend>
                  <label>
                    <GroupBox checked={shown === g.layers.length} mixed={shown > 0 && shown < g.layers.length} onChange={() => onToggle(g.layers, shown < g.layers.length)} />
                    {t(g.label)}
                  </label>
                </legend>
                <ul>
                  {g.layers.map((layer) => (
                    <li key={layer}>
                      <label className={dimmed.has(layer) ? 'is-dim' : undefined}>
                        <input type="checkbox" checked={!dimmed.has(layer)} onChange={() => onToggle([layer], dimmed.has(layer))} />
                        <Swatch layer={layer} mark={LAYER_STYLES[layer].mark} />
                        {t(`bp.layer.${layer}`)}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )
          })}
        </div>
      )}
    </aside>
  )
}

const LAYER_COUNT = Object.keys(LAYER_STYLES).length
