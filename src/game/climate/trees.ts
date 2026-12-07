export type TreeKind = 'broadleaf' | 'pine'

export interface TreeSpot {
  x: number
  z: number
  kind: TreeKind
  scale: number
}

export const TRUNK = { radius: 0.25, height: 2.2 }

const spots = (list: [number, number, TreeKind, number][]): TreeSpot[] => list.map(([x, z, kind, scale]) => ({ x, z, kind, scale }))

/** World map: offsets from the spawn point, either side of the parking. */
export const WORLD_TREES = spots([
  [-9, -6, 'broadleaf', 1],
  [-11, 4, 'pine', 1.1],
  [9, -3, 'broadleaf', 1.2],
  [11, 7, 'broadleaf', 0.9],
])

/** Test lab: just east of the fleet, short of the fuel station. */
export const LAB_TREES = spots([
  [34, -7, 'broadleaf', 1],
  [38, -1, 'pine', 1.1],
  [34, 6, 'broadleaf', 1.2],
  [39, 11, 'broadleaf', 0.9],
])
