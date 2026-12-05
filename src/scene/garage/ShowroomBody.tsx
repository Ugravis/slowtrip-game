import { useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Pose } from '@/game/garage'
import { TRAILERS, type TrailerId } from '@/game/trailer'
import { VEHICLES, type IndependentSpec, type SolidAxleSpec, type VehicleId, type VehicleSim } from '@/game/vehicle'
import { BodyShell } from '@/scene/vehicle/BodyShell'
import { CargoBayView } from '@/scene/vehicle/CargoBayView'
import { ChassisFrame } from '@/scene/vehicle/ChassisFrame'
import { CockpitView } from '@/scene/vehicle/CockpitView'
import { Driveline } from '@/scene/vehicle/Driveline'
import { FuelTankView } from '@/scene/vehicle/FuelTankView'
import { TrailerTailLights, VehicleHeadlights } from '@/scene/vehicle/Headlights'
import { VehicleHitch } from '@/scene/vehicle/HitchView'
import { IndependentRig } from '@/scene/vehicle/IndependentRig'
import { SolidAxleAssembly, SolidAxleSprings, springAnchors } from '@/scene/vehicle/SolidAxleRig'
import { showroomPoses } from './showroomPoses'
import { TowPointView } from '@/scene/vehicle/TowPointView'
import { WinchView } from '@/scene/vehicle/WinchView'
import { TrailerParts } from '@/scene/trailer/TrailerParts'
import { vehicleCargo } from '@/state/cargoStore'
import { trailerCargo, trailers, vehicleSims } from '@/state/trailerStore'
import { useGarageStore } from '@/state/garageStore'
import { useVehicleStore, vehicleDamage, vehicleIgnition } from '@/state/vehicleStore'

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

/** The vehicle as it stands in the hangar, redrawn on the showroom floor with its fitted hitch and lamps. */
export const ShowroomVehicle = ({ id }: { id: VehicleId }) => {
  const live = vehicleSims[id]
  const sim = useMemo(() => ({ current: live ? awake(live) : null }), [live])
  const poses = useMemo(() => (live ? showroomPoses(live) : []), [live])
  const lit = useGarageStore((s) => s.lit)
  const lights = useVehicleStore((s) => s.vehicles[id].lights) || lit
  const chassisRef = useRef<Group>(null)
  const spec = VEHICLES[id].spec
  const solid = spec.kind === 'solidAxle' ? (spec as SolidAxleSpec) : null
  const axleRefs = useMemo(() => spec.axles.map(() => ({ current: null }) as RefObject<Group | null>), [spec])
  const springTops = useMemo(() => (solid ? springAnchors(solid).map((a) => a.top) : []), [solid])
  if (!live || !poses[0]) return null
  return (
    <>
      <Placed pose={poses[0]} groupRef={chassisRef}>
        <BodyShell spec={spec} />
        {solid && <ChassisFrame spec={spec} anchors={springTops} />}
        <VehicleHeadlights id={id} spec={spec} on={lights} />
        <FuelTankView id={id} spec={spec} />
        <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
        {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
        <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} />
        <VehicleHitch id={id} />
        {!solid && <IndependentRig spec={spec as IndependentSpec} sim={sim} />}
        <CockpitView id={id} cockpit={spec.cockpit} sim={sim} />
        <Driveline spec={spec} sim={sim} chassisRef={chassisRef} axleRefs={solid ? axleRefs : undefined} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} />
      </Placed>
      {solid &&
        solid.axles.map((_, axle) => (
          <Placed key={axle} pose={poses[axle + 1]!} groupRef={axleRefs[axle]}>
            <SolidAxleAssembly spec={solid} axle={axle} sim={sim} />
          </Placed>
        ))}
      {solid && <SolidAxleSprings spec={solid} sim={sim} chassisRef={chassisRef} axleRefs={axleRefs} />}
    </>
  )
}

/** The trailer the vehicle came in with, on the showroom floor with its fitted tail lamps. */
export const ShowroomTrailer = ({ id, vehicle }: { id: TrailerId; vehicle: VehicleId }) => {
  // Lit with the vehicle's lights, as when towed, or while a lamp option is unfolded.
  const lit = useGarageStore((s) => s.lit)
  const lights = useVehicleStore((s) => s.vehicles[vehicle].lights) || lit
  const live = trailers[id]
  const sim = useMemo(() => ({ current: live ? awake(live.sim) : null }), [live])
  const poses = useMemo(() => (live ? showroomPoses(live.sim) : []), [live])
  const { spec, tuning } = TRAILERS[id]
  if (!live || !poses[0]) return null
  return (
    <Placed pose={poses[0]}>
      <BodyShell spec={spec} />
      <TrailerParts spec={spec} tuning={tuning} coupled={live.tractor !== null} drawbarOffset={live.drawbarOffset} />
      <TrailerTailLights id={id} spec={spec} on={lights} />
      <CargoBayView hold={trailerCargo[id]} />
      <IndependentRig spec={spec} sim={sim} />
      {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
    </Placed>
  )
}
