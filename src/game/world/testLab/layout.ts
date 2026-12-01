import { blockHeightAt } from './blocks'
import { fuelStation } from './fuelStation'
import { laneChange, skidPad, straight } from './courseStations'
import { forestTrail, rockGarden } from './natureStations'
import { hardGround } from './hardGround'
import { mountainRoad } from './mountainRoad'
import { roughGround } from './roughGround'
import type { StationOut } from './stationKit'
import { continuousRamp, crossAxle, ditches, jumps, sideSlope, speedHumps, steppedRamp, steps, washboard } from './stations'
import type { LabStation, TestLabLayout } from './types'

const SIZE = 800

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
  const fuel = fuelStation(40, 25)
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
    skidPad(110),
    straight(270, -340, 340),
    mountainRoad(-130, -40),
    fuel,
  ]
  return {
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
  }
}

/** Surface height under a point: highest block there, else the floor. Rocks, wood and cones are ignored. */
export const labHeightAt = (layout: TestLabLayout, x: number, z: number): number => {
  let h = 0
  for (const b of layout.blocks) {
    const y = blockHeightAt(b, x, z)
    if (y !== null && y > h) h = y
  }
  return h
}

/** Station whose area contains the point, if any. */
export const stationAt = (layout: TestLabLayout, x: number, z: number): LabStation | null =>
  layout.stations.find(({ bounds: b }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) ?? null
