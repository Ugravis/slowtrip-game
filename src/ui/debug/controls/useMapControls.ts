import { useControls } from 'leva'
import type { MapId } from '@/state/mapStorage'
import { useDebugStore } from '@/state/debugStore'
import { segmented } from '../plugins/segmented'
import { onEdit } from './levaUtils'

const LABELS: Record<MapId, string> = { world: 'World', testLab: 'Test lab', lab: 'Lab' }
const BY_LABEL = Object.fromEntries(Object.entries(LABELS).map(([id, label]) => [label, id])) as Record<string, MapId>

/** Map switch, first row of the panel. */
export const useMapControls = (): void => {
  const s = useDebugStore.getState()

  useControls({
    map: segmented({
      selected: LABELS[s.map],
      options: Object.values(LABELS),
      onChange: onEdit<string>((label) => s.setMap(BY_LABEL[label]!)),
    }),
  })
}
