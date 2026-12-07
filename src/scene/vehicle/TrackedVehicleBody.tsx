import { RigidBody, useBeforePhysicsStep, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { bedPoint, gatePoint } from '@/game/mechanism'
import { modelOf, onHouse, pivotZOf, TrackedVehicle, volumeOnHouse, type TrackedSpec, type VehicleSim, type VehicleUnitId } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useFitStore } from '@/state/fitStore'
import { useVehicleStore, vehicleBeacon, vehicleDamage, vehicleIgnition, vehicleSlew, vehicleTipper } from '@/state/vehicleStore'
import { useVehicleLoop } from './useVehicleLoop'
import { BodyCollider, BodyShell, ShellBoxes, bodyColliderArgs } from './BodyShell'
import { CargoBayView } from './CargoBayView'
import { InteriorView } from './InteriorView'
import { vehicleCargo } from '@/state/cargoStore'
import { FuelTankView } from './FuelTankView'
import { Beacons } from './Beacons'
import { VehicleHeadlights } from './Headlights'
import { TowPointView } from './TowPointView'
import { VehicleHitch } from './HitchView'
import { WinchView } from './WinchView'
import { TrackedRig } from './TrackedRig'
import { CockpitView } from './CockpitView'
import { SlewGroup, SwingRingView } from './SlewGroup'
import { TipperView, tippedVolumes } from './TipperView'
import { vehicleSpecs } from '@/state/liveSpecs'

interface Props {
  id: VehicleUnitId
  spawn: Vec3
  groundAt: (x: number, z: number) => number
  /** Visual root following the interpolated chassis transform; read by the chase camera. */
  chassisRef: RefObject<Group | null>
}

/**
 * Tracked vehicle: one chassis body, road wheels sprung from it, belts around them (see TrackedVehicle). With a
 * slewing ring, everything over it (body volumes and their colliders, cab, engine, lamps, tank, tow points) turns
 * with the house; what sits under it stays on the hull (a turret's carrier: cab, engine, lamps).
 */
export const TrackedVehicleBody = ({ id, spawn, groundAt, chassisRef }: Props) => {
  const spec = vehicleSpecs[id] as TrackedSpec
  const bodyColliders = useMemo(() => bodyColliderArgs(spec), [spec])
  const bodyRef = useRef<RapierRigidBody>(null)
  const sim = useRef<VehicleSim | null>(null)
  const { world, rapier } = useRapier()
  const lights = useVehicleStore((s) => s.vehicles[id].lights)
  // A garage layout swaps `spec.interior`: redraw with it.
  useFitStore((s) => s.vehicles[id].layout)
  const slew = vehicleSlew[id]
  const tipper = vehicleTipper[id]
  const beacon = vehicleBeacon[id]
  // The dump bed's volumes (gate included) are drawn by its view, tipped.
  const tipped = useMemo(() => tippedVolumes(spec), [spec])
  const split = useMemo(() => {
    const fixed = spec.body.filter((_, i) => !tipped.has(i))
    if (!slew) return tipped.size > 0 ? { base: fixed, house: [] } : null
    return { base: fixed.filter((v) => !volumeOnHouse(slew.ring, v)), house: fixed.filter((v) => volumeOnHouse(slew.ring, v)) }
  }, [spec, slew, tipped])
  // What else rides on the house, each by its height: lamps, fuel filler, driver, tow points.
  const on = useMemo(() => {
    const ring = slew?.ring
    const up = (y: number): boolean => !!ring && onHouse(ring, y)
    return {
      lamps: up(spec.lamps?.head.y ?? 0),
      beacons: up(spec.beacons?.[0]?.y ?? 0),
      fuel: up(spec.fuel.filler.y),
      cockpit: up(spec.cockpit?.hip.y ?? 0),
      towHouse: spec.towPoints.filter((t) => up(t.mount.y)),
      towBase: spec.towPoints.filter((t) => !up(t.mount.y)),
    }
  }, [spec, slew])
  const colliderRefs = useRef<(RapierCollider | null)[]>([])
  const placedAngle = useRef(0)
  const placedTip = useRef({ bed: 0, gate: 0, center: { x: 0, y: 0, z: 0 } })

  // The house's colliders follow its swing about the ring's axis, before the step that reads them.
  useBeforePhysicsStep(() => {
    // The dump bed's colliders follow its tilt, its gate's its swing too.
    const tip = tipper && placedTip.current
    if (tip && (tipper.angle !== tip.bed || (tipper.gate?.angle ?? 0) !== tip.gate)) {
      const bed = (tip.bed = tipper.angle)
      const gate = (tip.gate = tipper.gate?.angle ?? 0)
      const t = tipper.spec
      const place = (i: number, tilt: number, at: Vec3) => {
        const c = colliderRefs.current[i]
        if (!c) return
        c.setTranslationWrtParent(at)
        c.setRotationWrtParent({ x: Math.sin(tilt / 2), y: 0, z: 0, w: Math.cos(tilt / 2) })
      }
      for (const i of t.body) place(i, bed, bedPoint(t, bed, spec.body[i]!.center, tip.center))
      if (t.gate) place(t.gate.body, bed - gate, gatePoint(t, bed, gate, spec.body[t.gate.body]!.center, tip.center))
    }
    if (!slew || slew.angle === placedAngle.current) return
    placedAngle.current = slew.angle
    const cos = Math.cos(slew.angle)
    const sin = Math.sin(slew.angle)
    const half = slew.angle / 2
    const rotation = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }
    spec.body.forEach((v, i) => {
      const c = colliderRefs.current[i]
      if (!c || !volumeOnHouse(slew.ring, v)) return
      const { x, y } = v.center
      const pivot = pivotZOf(slew.ring)
      const z = v.center.z - pivot
      c.setTranslationWrtParent({ x: x * cos + z * sin, y, z: pivot - x * sin + z * cos })
      c.setRotationWrtParent(rotation)
    })
  })

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const s = new TrackedVehicle(world, rapier, body, spec, useDebugStore.getState().vehicle[modelOf(id)])
    sim.current = s
    return () => {
      sim.current = null
      s.dispose()
    }
  }, [world, rapier, id, spec])

  const spawnPosition = useVehicleLoop(id, sim, spawn, groundAt)
  const initial = spawnPosition()

  return (
    <RigidBody ref={bodyRef} colliders={false} position={[initial.x, initial.y, initial.z]} ccd>
      {bodyColliders.map((c, i) => (
        <BodyCollider
          key={i}
          ref={(r) => {
            colliderRefs.current[i] = r
          }}
          volume={c}
          density={0}
          friction={0.6}
        />
      ))}
      <group ref={chassisRef}>
        {split ? <ShellBoxes volumes={split.base} /> : <BodyShell spec={spec} />}
        <SlewGroup slew={slew}>{split && <ShellBoxes volumes={split.house} />}</SlewGroup>
        <SlewGroup slew={slew} fixed={!on.lamps}>
          <VehicleHeadlights id={id} spec={spec} on={lights} />
        </SlewGroup>
        {spec.beacons && beacon && (
          <SlewGroup slew={slew} fixed={!on.beacons}>
            <Beacons points={spec.beacons} beacon={beacon} kit={spec.parts?.beacon} />
          </SlewGroup>
        )}
        <SlewGroup slew={slew} fixed={!on.fuel}>
          <FuelTankView id={id} spec={spec} />
        </SlewGroup>
        <SlewGroup slew={slew} fixed={!on.cockpit}>
          <CockpitView id={id} cockpit={vehicleSpecs[id].cockpit} sim={sim} />
        </SlewGroup>
        {on.towHouse.length > 0 && (
          <SlewGroup slew={slew}>
            <TowPointView points={on.towHouse} road={spec.roadLayout !== undefined} />
          </SlewGroup>
        )}
        <TowPointView points={on.towBase} road={spec.roadLayout !== undefined} />
        {tipper ? (
          <TipperView spec={spec} tipper={tipper}>
            <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
          </TipperView>
        ) : (
          <CargoBayView hold={vehicleCargo[id]} vehicle={id} />
        )}
        {spec.interior && <InteriorView id={id} spec={spec.interior} body={bodyRef} />}
        {spec.winches?.map((w) => <WinchView key={w.label} spec={w} />)}
        <VehicleHitch id={id} />
        <TrackedRig spec={spec} sim={sim} ignition={vehicleIgnition[id]} damage={vehicleDamage[id]} slew={slew} />
        {spec.swingRing && <SwingRingView ring={spec.swingRing} />}
      </group>
    </RigidBody>
  )
}
