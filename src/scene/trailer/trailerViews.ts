import type { Group } from 'three'
import { TRAILER_IDS, type TrailerId } from '@/game/trailer'

/** Each trailer's visual root, following its interpolated chassis: what draws things fastened to it (winch cables). */
export const trailerViews: Record<TrailerId, Group | null> = Object.fromEntries(TRAILER_IDS.map((id) => [id, null])) as Record<TrailerId, Group | null>
