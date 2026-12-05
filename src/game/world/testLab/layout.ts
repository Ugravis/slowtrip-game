import { blockHeightAt, toWorld, type HeightBlock } from './blocks'
import { depotAndRefuge } from './cargoSites'
import { fuelStation } from './fuelStation'
import { repairShop } from './repairShop'
import { garage } from './garage'
import { laneChange, skidPad, straight } from './courseStations'
import { forestTrail, rockGarden } from './natureStations'
import { hardGround } from './hardGround'
import { mountainRoad } from './mountainRoad'
import { roughGround } from './roughGround'
import type { StationOut } from './stationKit'
import { continuousRamp, crossAxle, ditches, jumps, sideSlope, speedHumps, steppedRamp, steps, washboard } from './stations'
import type { LabStation, TestLabLayout } from './types'
import { propAnchorCandidates, winchPark } from './winchStation'

const SIZE = 800
/** Where the mountain road starts, heading north. */
const MOUNTAIN_ROAD = { x: -130, z: -40 }

export interface LabVehicleSize {
  wheelBase: number
  track: number
  /** Body width, sizes the lane-change gates. */
  width: number
}

/**
 * Fixed greybox map: lanes 15 m apart running north from the spawn, a mountain road west of them,
 * open areas to the south. Deterministic.
 */
export const buildTestLab = (vehicle: LabVehicleSize): TestLabLayout => {
  // Between the spawn row and the skid pad, east of the fleet.
  const fuel = fuelStation(50, 25)
  // East of the fuel station, same row.
  const repair = repairShop(75, 25)
  // South of the repair shop, clear of the skid pad (west) and the depot (north-east).
  const hangar = garage(68, 66)
  // East of the repair shop, same row; the refuge it supplies just beyond, past one bend.
  const { depot, refuge } = depotAndRefuge(92, 25)
  const out: StationOut[] = [
    steppedRamp(-90),
    continuousRamp(-75),
    sideSlope(-60),
    crossAxle(-45, vehicle.wheelBase, vehicle.track),
    steps(-30),
    ditches(-15),
    laneChange(0, vehicle.width),
    washboard(15),
    rockGarden(30),
    forestTrail(45),
    speedHumps(60),
    jumps(75),
    roughGround(90),
    hardGround(105),
    skidPad(125),
    straight(270, -340, 340),
    mountainRoad(MOUNTAIN_ROAD.x, MOUNTAIN_ROAD.z),
    fuel,
    repair,
    hangar,
    depot,
    refuge,
    // West of the fleet.
    ...winchPark(),
  ]
  const layout: TestLabLayout = {
    size: SIZE,
    spawn: { x: 0, y: 0, z: 0 },
    stations: out.map((o) => o.station),
    blocks: out.flatMap((o) => o.blocks ?? []),
    rocks: out.flatMap((o) => o.rocks ?? []),
    wood: out.flatMap((o) => o.wood ?? []),
    cones: out.flatMap((o) => o.cones ?? []),
    labels: out.flatMap((o) => o.labels ?? []),
    segments: out.flatMap((o) => o.segments ?? []),
    rings: out.flatMap((o) => o.rings ?? []),
    pumps: fuel.pumps,
    repairBays: repair.bays,
    garages: hangar.garages,
    cargoSites: [depot.site, refuge.site],
    bollards: out.flatMap((o) => o.bollards ?? []),
    anchors: [],
    anchorCandidates: [],
  }
  layout.anchorCandidates = propAnchorCandidates(layout.rocks, layout.wood)
  const props = layout.anchorCandidates.filter((c) => c.status === 'kept').map((c) => c.anchor)
  layout.anchors = [...out.flatMap((o) => o.anchors ?? []), ...props]
  return layout
}

interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}
const boxes = new WeakMap<HeightBlock, Box>()

/** World bounding box of a block's footprint, computed once. */
const boxOf = (b: HeightBlock): Box => {
  let box = boxes.get(b)
  if (box) return box
  box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const s of [b.s[0]!, b.s[b.s.length - 1]!])
    for (const t of [b.t[0]!, b.t[b.t.length - 1]!]) {
      const w = toWorld(b.place, s, t)
      box.minX = Math.min(box.minX, w.x)
      box.maxX = Math.max(box.maxX, w.x)
      box.minZ = Math.min(box.minZ, w.z)
      box.maxZ = Math.max(box.maxZ, w.z)
    }
  boxes.set(b, box)
  return box
}

/**
 * Surface height under a point: highest block there, else the floor. Rocks, wood and cones are ignored.
 * Blocks whose footprint box misses the point are skipped: winch cables sample it every step.
 */
export const labHeightAt = (layout: TestLabLayout, x: number, z: number): number => {
  let h = 0
  for (const b of layout.blocks) {
    const box = boxOf(b)
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue
    const y = blockHeightAt(b, x, z)
    if (y !== null && y > h) h = y
  }
  return h
}

/** Station whose area contains the point, if any. */
export const stationAt = (layout: TestLabLayout, x: number, z: number): LabStation | null =>
  layout.stations.find(({ bounds: b }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) ?? null
