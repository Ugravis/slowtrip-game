/** What a vehicle can haul, in whole units. */
export type GoodId = 'food' | 'water' | 'firewood' | 'gas' | 'dev'

export interface GoodSpec {
  /** Mass of one unit, in kg. */
  mass: number
  /** Room one unit takes, in m³. */
  volume: number
  /** Crate color in the load bay. */
  color: string
}

export const GOODS: Record<GoodId, GoodSpec> = {
  // Crate of tinned and dry food.
  food: { mass: 20, volume: 0.05, color: '#b08850' },
  // 20 L jerrycan of drinking water.
  water: { mass: 21, volume: 0.025, color: '#3f86c8' },
  // Bundle of split logs.
  firewood: { mass: 30, volume: 0.1, color: '#6e4a2c' },
  // Full 13 kg propane bottle.
  gas: { mass: 28, volume: 0.04, color: '#c9cdd2' },
  // Debug ballast, set from the debug panel: 1 kg units taking no room. No site supplies or takes it.
  dev: { mass: 1, volume: 0, color: '#c04ad0' },
}

/** Every good, in a fixed order: lists, load order in the bay. */
export const GOOD_IDS = Object.keys(GOODS) as GoodId[]

/** A zero count per good. */
export const noGoods = (): Record<GoodId, number> => Object.fromEntries(GOOD_IDS.map((id) => [id, 0])) as Record<GoodId, number>
