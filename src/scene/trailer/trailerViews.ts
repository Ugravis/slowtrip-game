import type { Group } from 'three'
import { TRAILER_UNITS, type TrailerUnitId } from '@/game/trailer'

/** Each trailer's visual root, following its interpolated chassis: what draws things fastened to it (winch cables). */
export const trailerViews: Record<TrailerUnitId, Group | null> = Object.fromEntries(TRAILER_UNITS.map((id) => [id, null])) as Record<TrailerUnitId, Group | null>
