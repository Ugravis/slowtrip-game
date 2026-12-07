import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { hotspotsOf, type Pose } from '@/game/garage'
import type { InteriorSpec } from '@/game/interior'
import { toWorld } from '@/game/vehicle/attitude'
import { trailerModelOf, TRAILERS, type TrailerUnitId } from '@/game/trailer'
import { modelOf, type SolidAxleSpec, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { BodyModel } from '@/scene/vehicle/BodyModel'
import { BODY_MODELS } from '@/scene/vehicle/bodyModels'
import { BodyShell, ShellBoxes } from '@/scene/vehicle/BodyShell'
import { VehiclePaint } from '@/scene/vehicle/VehiclePaint'
import { SwingRingView } from '@/scene/vehicle/SlewGroup'
import { TipperView, tippedVolumes } from '@/scene/vehicle/TipperView'
import { CargoBayView } from '@/scene/vehicle/CargoBayView'
import { ChassisFrame } from '@/scene/vehicle/ChassisFrame'
import { CockpitView } from '@/scene/vehicle/CockpitView'
import { Driveline } from '@/scene/vehicle/Driveline'
import { FuelTankView } from '@/scene/vehicle/FuelTankView'
import { TrailerTailLights, VehicleHeadlights, useVehicleLenses } from '@/scene/vehicle/Headlights'
import { VehicleHitch } from '@/scene/vehicle/HitchView'
import { IndependentRig } from '@/scene/vehicle/IndependentRig'
import type { ArticulatedSpec } from '@/scene/vehicle/ArticulatedRig'
import { ArticulatedFrames } from '@/scene/vehicle/ArticulatedVehicleBody'
import { TrackedRig } from '@/scene/vehicle/TrackedRig'
import { SolidAxleAssembly, SolidAxleSprings, springAnchors } from '@/scene/vehicle/SolidAxleRig'
import { InteriorModel } from '@/scene/vehicle/InteriorView'
import { DimGroup } from './DimGroup'
import { showroomPoses } from './showroomPoses'
import { TowPointView } from '@/scene/vehicle/TowPointView'
import { WinchView } from '@/scene/vehicle/WinchView'
import { CARAVAN_LEAF, TrailerParts } from '@/scene/trailer/TrailerParts'
import { vehicleCargo } from '@/state/cargoStore'
import { trailerCargo, trailers, vehicleSims } from '@/state/trailerStore'
import { useFitStore } from '@/state/fitStore'
import { garageView, showroomDoors, useGarageStore } from '@/state/garageStore'
import { useVehicleStore, vehicleDamage, vehicleIgnition, vehicleTipper } from '@/state/vehicleStore'
import { trailerSpecs, vehicleSpecs } from '@/state/liveSpecs'

/**
 * A frozen simulation that never says it sleeps: the rigs skip a sleeping body's frame, and the
 * showroom draws only a few frames. Everything else reads through to the real one (the game is paused).
 */
const awake = (sim: VehicleSim): VehicleSim => {
  const chassis = Object.create(sim.chassis, { isSleeping: { value: () => false } })
  return Object.create(sim, { chassis: { value: chassis } }) as VehicleSim
}

const Placed = ({ pose, groupRef, children }: { pose: Pose; groupRef?: RefObject<Group | null>; children: React.ReactNode }) => (
  <group ref={groupRef} position={[pose.p.x, pose.p.y, pose.p.z]} quaternion={[pose.q.x, pose.q.y, pose.q.z, pose.q.w]}>
    {children}
  </group>
)

/**
 * The dots of the body shown, in showroom space: its doors, switches and folding seats (chassis points
 * moved to where the body stands). Cleared with the body.
 */
const useHotspots = (pose: Pose | undefined, interior: InteriorSpec | undefined): void => {
  useEffect(() => {
    if (!pose) return
    const spots = hotspotsOf(interior).map((h) => ({ ...h, world: toWorld(pose.p, pose.q, h.at) }))
    useGarageStore.setState({ hotspots: spots })
    garageView.invalidate()
    return () => useGarageStore.setState({ hotspots: [] })
  }, [pose, interior])
}

/**
 * The vehicle as it stands in the hangar, redrawn on the showroom floor with its fitted hitch and lamps; a drawn
 * vehicle as in the world (its model, the kit's parts, its paint), its doors shut.
 */
export const ShowroomVehicle = ({ id }: { id: VehicleUnitId }) => {
  const live = vehicleSims[id]
  const sim = useMemo(() => ({ current: live ? awake(live) : null }), [live])
  const poses = useMemo(() => (live ? showroomPoses(live) : []), [live])
  const lit = useGarageStore((s) => s.lit)
  const dim = useGarageStore((s) => s.focus === 'fitout')
  const hudPreview = useGarageStore((s) => s.focus === 'hud')
  const lights = useVehicleStore((s) => s.vehicles[id].lights) || lit
  const lenses = useVehicleLenses(id, lights)
  // A garage layout swaps `spec.interior`: redraw with it.
  const layout = useFitStore((s) => s.vehicles[id].layout)
  const furniture = useFitStore((s) => s.vehicles[id].furnitureColor)
  const chassisRef = useRef<Group>(null)
  const spec = vehicleSpecs[id]
  const model = BODY_MODELS[modelOf(id)]
  const kit = spec.parts !== undefined
  useHotspots(poses[0], spec.interior)
  const solid = spec.kind === 'solidAxle' ? (spec as SolidAxleSpec) : null
  const articulated = spec.kind === 'independent' && spec.articulation ? (spec as ArticulatedSpec) : null
  const axleRefs = useMemo(() => spec.axles.map(() => ({ current: null }) as RefObject<Group | null>), [spec])
  const springTops = useMemo(() => (solid ? springAnchors(solid).map((a) => a.top) : []), [solid])
  // A dump bed draws its own volumes, tipped as it stands.
  const tipper = vehicleTipper[id]
  const fixed = useMemo(() => {
    const tipped = tippedVolumes(spec)
    return tipped.size > 0 ? spec.body.filter((_, i) => !tipped.has(i)) : null
  }, [spec])
  if (!live || !poses[0]) return null
  return (
    <VehiclePaint id={id}>
      <Placed pose={poses[0]} groupRef={chassisRef}>
        {/* Faint while the fit-out is the subject; the room and the load bay stay as they are. */}
        <DimGroup dim={dim} again={lights}>
          {articulated ? (
            <ArticulatedFrames spec={articulated} sim={sim} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
          ) : model ? (
            <Suspense fallback={<BodyShell spec={spec} />}>
              <BodyModel url={model} lenses={lenses} />
            </Suspense>
          ) : fixed ? (
            <ShellBoxes volumes={fixed} />
          ) : (
            <BodyShell spec={spec} />
          )}
          {tipper && (
            <TipperView spec={spec} tipper={tipper}>
              <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
            </TipperView>
          )}
          {spec.kind === 'tracked' && spec.swingRing && <SwingRingView ring={spec.swingRing} />}
          {solid && <ChassisFrame spec={spec} anchors={springTops} kit={kit} />}
          {/* A drawn model's lenses are its own lamp parts. */}
          {!model && <VehicleHeadlights id={id} spec={spec} on={lights} />}
          <FuelTankView id={id} spec={spec} kit={kit} />
          {spec.winches?.map((w) => <WinchView key={w.label} spec={w} kit={kit} />)}
          {!articulated && <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} kit={kit} />}
          <VehicleHitch id={id} kit={kit} />
          {spec.kind === 'independent' && !articulated && <IndependentRig spec={spec} sim={sim} />}
          <CockpitView id={id} cockpit={spec.cockpit} sim={sim} parts={spec.parts} hudPreview={hudPreview} />
          {articulated ? null : spec.kind === 'tracked' ? (
            <TrackedRig spec={spec} sim={sim} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} slew={null} />
          ) : (
            <Driveline spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={solid ? axleRefs : undefined} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} covered={model !== undefined} engine={spec.parts?.engine} />
          )}
        </DimGroup>
        {!tipper && <CargoBayView hold={vehicleCargo[id]} vehicle={id} />}
        {spec.interior && <InteriorModel spec={spec.interior} doors={showroomDoors(spec.interior)} woodColor={furniture} key={layout} />}
      </Placed>
      {solid && (
        <DimGroup dim={dim}>
          {solid.axles.map((_, axle) => (
            <Placed key={axle} pose={poses[axle + 1]!} groupRef={axleRefs[axle]}>
              <SolidAxleAssembly spec={solid} axle={axle} sim={sim} model={model} kit={kit} />
            </Placed>
          ))}
          <SolidAxleSprings spec={solid} sim={sim} chassisRef={chassisRef} axleRefs={axleRefs} kit={kit} />
        </DimGroup>
      )}
    </VehiclePaint>
  )
}

/** The trailer the vehicle came in with, on the showroom floor with its fitted tail lamps. */
export const ShowroomTrailer = ({ id, vehicle }: { id: TrailerUnitId; vehicle: VehicleUnitId }) => {
  // Lit with the vehicle's lights, as when towed, or while a lamp option is unfolded.
  const lit = useGarageStore((s) => s.lit)
  const dim = useGarageStore((s) => s.focus === 'fitout')
  const lights = useVehicleStore((s) => s.vehicles[vehicle].lights) || lit
  // A garage layout swaps `spec.interior`: redraw with it.
  const layout = useFitStore((s) => s.trailers[id].layout)
  const furniture = useFitStore((s) => s.trailers[id].furnitureColor)
  const live = trailers[id]
  const sim = useMemo(() => ({ current: live ? awake(live.sim) : null }), [live])
  const poses = useMemo(() => (live ? showroomPoses(live.sim) : []), [live])
  const spec = trailerSpecs[id]
  const { tuning } = TRAILERS[trailerModelOf(id)]
  useHotspots(poses[0], spec.interior)
  if (!live || !poses[0]) return null
  return (
    <Placed pose={poses[0]}>
      <DimGroup dim={dim} again={lights}>
        <BodyShell spec={spec} />
        <TrailerParts spec={spec} tuning={tuning} coupled={live.tractor !== null} drawbarOffset={live.drawbarOffset} />
        <TrailerTailLights id={id} spec={spec} on={lights} />
        <IndependentRig spec={spec} sim={sim} />
        {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
      </DimGroup>
      <CargoBayView hold={trailerCargo[id]} />
      {spec.interior && <InteriorModel spec={spec.interior} doors={showroomDoors(spec.interior)} woodColor={furniture} leafLook={CARAVAN_LEAF} key={layout} />}
    </Placed>
  )
}
