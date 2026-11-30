import { bodyBounds, VEHICLES, VEHICLE_IDS } from '@/game/vehicle'
import { buildTestLab } from './layout'
import type { TestLabLayout } from './types'

let cached: TestLabLayout | null = null

/** The lab sized for the fleet, built once: bumps follow its wheelbase and track, gates its widest body. */
export const getTestLab = (): TestLabLayout => {
  if (!cached) {
    const specs = VEHICLE_IDS.map((id) => VEHICLES[id].spec)
    const widths = specs.map((s) => {
      const { min, max } = bodyBounds(s)
      return max.x - min.x
    })
    cached = buildTestLab({ wheelBase: specs[0]!.wheelBase, track: specs[0]!.track, width: Math.max(...widths) })
  }
  return cached
}
