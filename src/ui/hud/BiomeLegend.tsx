import { useT, type MessageKey } from '@/i18n'
import { BIOME_DEBUG_COLORS } from '@/game/world/terrain'
import { useDebugStore } from '@/state/debugStore'
import './BiomeLegend.css'

const ENTRIES = [
  ['biome.lakes', BIOME_DEBUG_COLORS.lakes],
  ['biome.plains', BIOME_DEBUG_COLORS.plains],
  ['biome.mountains', BIOME_DEBUG_COLORS.mountains],
] as const satisfies readonly (readonly [MessageKey, string])[]

export const BiomeLegend = () => {
  const t = useT()
  const view = useDebugStore((s) => s.biomeView)
  if (view === 'off') return null
  return (
    <div className="biome-legend">
      {view === 'gradient' ? (
        <>
          <div
            className="biome-legend__gradient"
            style={{ background: `linear-gradient(90deg, ${ENTRIES.map(([, c]) => c).join(', ')})` }}
          />
          <ul className="biome-legend__labels">
            {ENTRIES.map(([label]) => (
              <li key={label}>{t(label)}</li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="biome-legend__swatches">
          {ENTRIES.map(([label, color]) => (
            <li key={label}>
              <span className="biome-legend__swatch" style={{ background: color }} />
              {t(label)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
