import { createRef, useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { FLEET_SPAWN, VEHICLE_IDS, type VehicleId } from '@/game/vehicle'
import { sampleHeight } from '@/game/world/terrain'
import { LAB_START, buildLab } from '@/game/world/lab'
import { getTestLab, labHeightAt } from '@/game/world/testLab'
import { HumanSilhouette } from '@/scene/actors/HumanSilhouette'
import { ChaseCamera } from '@/scene/player/ChaseCamera'
import { CockpitCamera } from '@/scene/player/CockpitCamera'
import { FlyCamera } from '@/scene/player/FlyCamera'
import { InputBinding } from '@/scene/player/InputBinding'
import { MapCamera } from '@/scene/player/MapCamera'
import { Walker } from '@/scene/player/Walker'
import { VehicleFleet } from '@/scene/vehicle/VehicleFleet'
import { TrailerFleet } from '@/scene/trailer/TrailerFleet'
import { WinchLayer } from '@/scene/vehicle/WinchLayer'
import { useDebugStore } from '@/state/debugStore'
import { useLabStore } from '@/state/labStore'
import { usePauseStore } from '@/state/pauseStore'
import { ParkingSigns } from './ParkingSigns'
import { SpawnMarker } from './SpawnMarker'
import { Terrain } from './Terrain'
import { TestLab } from './testLab/TestLab'
import { useTerrain } from './useTerrain'
import { Water } from './Water'
import { InteractionMarkers } from './InteractionMarkers'

interface ActorsProps {
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  size: number
  /** One vehicle, the active one, standing on the spawn: no parking. */
  solo?: boolean
}

/** Everything that lives on any map: vehicles, walker, input and cameras. */
const ActorsBody = ({ spawn, groundAt, size, solo = false }: ActorsProps) => {
  const cameraMode = useDebugStore((s) => s.cameraMode)
  const showInteractions = useDebugStore((s) => s.showInteractionPoints)
  const chassisRefs = useMemo(
    () => Object.fromEntries(VEHICLE_IDS.map((id) => [id, createRef<Group>()])) as Record<VehicleId, RefObject<Group | null>>,
    [],
  )

  return (
    <>
      {!solo && (
        <>
          <SpawnMarker center={spawn} layout={FLEET_SPAWN} />
          <ParkingSigns center={spawn} layout={FLEET_SPAWN} />
          <HumanSilhouette position={[spawn.x + FLEET_SPAWN.silhouette.x, spawn.y, spawn.z + FLEET_SPAWN.silhouette.z]} />
        </>
      )}
      <VehicleFleet spawn={spawn} groundAt={groundAt} chassisRefs={chassisRefs} solo={solo} />
      {/* After the vehicles: each step, a trailer reads the brakes its tractor just set. */}
      {!solo && <TrailerFleet spawn={spawn} groundAt={groundAt} />}
      <WinchLayer chassisRefs={chassisRefs} groundAt={groundAt} />
      <InputBinding />
      <ChaseCamera chassisRefs={chassisRefs} groundAt={groundAt} />
      <CockpitCamera chassisRefs={chassisRefs} />
      <Walker chassisRefs={chassisRefs} groundAt={groundAt} />
      <FlyCamera />
      {showInteractions && <InteractionMarkers chassisRefs={chassisRefs} />}
      {cameraMode === 'map' && <MapCamera size={size} />}
    </>
  )
}

/** A restart builds every actor anew (fresh bodies at the spawn); the map itself stays. */
const Actors = (props: ActorsProps) => {
  const run = usePauseStore((s) => s.run)
  return <ActorsBody key={run} {...props} />
}

const TerrainMap = () => {
  const terrain = useTerrain()
  // Water hides lake beds, which the biome overlay needs to show.
  const biomeView = useDebugStore((s) => s.biomeView)
  const { map } = terrain
  const groundAt = useCallback((x: number, z: number) => sampleHeight(map, x, z), [map])

  return (
    <>
      <Terrain data={terrain} />
      {biomeView === 'off' && <Water level={terrain.config.waterLevel} size={map.size} />}
      <Actors spawn={map.spawn} groundAt={groundAt} size={map.size} />
    </>
  )
}

const TestLabMap = () => {
  const layout = getTestLab()
  const groundAt = useCallback((x: number, z: number) => labHeightAt(layout, x, z), [layout])

  return (
    <>
      <TestLab layout={layout} />
      <Actors spawn={layout.spawn} groundAt={groundAt} size={layout.size} />
    </>
  )
}

/** Stable: a new spawn object would send the vehicle back to it. */
const LAB_SPAWN: Vec3 = { x: LAB_START.x, y: 0, z: LAB_START.z }

const LabMap = () => {
  const config = useLabStore((s) => s.config)
  const layout = useMemo(() => buildLab(config), [config])
  // A new groundAt would send the whole fleet back to the spawn: keep one, reading the current track.
  const current = useRef(layout)
  useLayoutEffect(() => {
    current.current = layout
  }, [layout])
  const groundAt = useCallback((x: number, z: number) => labHeightAt(current.current, x, z), [])

  return (
    <>
      <TestLab layout={layout} />
      <Actors spawn={LAB_SPAWN} groundAt={groundAt} size={layout.size} solo />
    </>
  )
}

export const World = () => {
  const map = useDebugStore((s) => s.map)
  if (map === 'testLab') return <TestLabMap />
  return map === 'lab' ? <LabMap /> : <TerrainMap />
}
