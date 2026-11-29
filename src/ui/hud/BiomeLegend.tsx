import { BIOME_DEBUG_COLORS } from '@/game/world/terrain'
import { useDebugStore } from '@/state/debugStore'
import './BiomeLegend.css'

const ENTRIES = [
  ['Lakes', BIOME_DEBUG_COLORS.lakes],
  ['Plains', BIOME_DEBUG_COLORS.plains],
  ['Mountains', BIOME_DEBUG_COLORS.mountains],
] as const

export const BiomeLegend = () => {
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
              <li key={label}>{label}</li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="biome-legend__swatches">
          {ENTRIES.map(([label, color]) => (
            <li key={label}>
              <span className="biome-legend__swatch" style={{ background: color }} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
