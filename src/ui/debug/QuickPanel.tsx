import { BLUEPRINTS_PATH, PAINT_PATH, PARTS_PATH } from '@/app/routes'
import type { MapId } from '@/state/mapStorage'
import { useDebugStore, type CameraMode } from '@/state/debugStore'
import { ClimateRow } from './ClimateRow'

const MAPS: { id: MapId; label: string }[] = [
  { id: 'world', label: 'World' },
  { id: 'testLab', label: 'Test lab' },
  { id: 'lab', label: 'Lab' },
]
const CAMERAS: CameraMode[] = ['player', 'fly', 'map']


const Row = <T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; label: string }[]; value: T; onPick: (id: T) => void }) => (
  <div className="quick-panel__row" role="group" aria-label={label}>
    <span className="quick-panel__label">{label}</span>
    <div className="quick-panel__options">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} className={o.id === value ? 'is-on' : undefined} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  </div>
)

/** Map and camera switches, and the links to the blueprints and the 3D asset debug pages (new tab): always in view above the debug panel. */
export const QuickPanel = () => {
  const map = useDebugStore((s) => s.map)
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const { setMap, setCameraMode } = useDebugStore.getState()
  return (
    <div className="quick-panel">
      <Row label="map" options={MAPS} value={map} onPick={setMap} />
      <Row label="camera" options={CAMERAS.map((id) => ({ id, label: id }))} value={cameraMode} onPick={setCameraMode} />
      <ClimateRow />
      <div className="quick-panel__row">
        <span className="quick-panel__label">pages</span>
        <div className="quick-panel__options">
          <a className="quick-panel__link" title="Vehicle blueprints" href={BLUEPRINTS_PATH} target="_blank" rel="noopener">
            Blueprints ↗
          </a>
          <a className="quick-panel__link" title="Parts kit" href={PARTS_PATH} target="_blank" rel="noopener">
            Parts kit ↗
          </a>
          <a className="quick-panel__link" title="Paint keys" href={PAINT_PATH} target="_blank" rel="noopener">
            Paint keys ↗
          </a>
        </div>
      </div>
    </div>
  )
}
