import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Shape, TubeGeometry, Vector3 } from 'three'
import { FuelPumpZone } from '@/game/interact'
import type { LabFuelPump } from '@/game/world/testLab'
import { ghost, metal } from '@/scene/vehicle/materials'
import { interactionSystem } from '@/state/interactStore'
import { STATIC_COLLIDER_GROUPS } from '@/game/physics/groups'

/** Pump housing: half extents, in meters. */
const HOUSING = { x: 0.3, y: 0.85, z: 0.45 }
const PIPE_RADIUS = 0.05
const PIPE_Y = 0.12
const FUEL_COLOR = '#d9a21b'
/** Fixed fuel level shown in the endless tank, as a share of its height. Visual only. */
const TANK_LEVEL = 0.65

/**
 * Liquid in a horizontal cylinder of radius `r`, filled to `TANK_LEVEL` of its height: the circle cut
 * by a flat surface, extruded along Z and centered on the tank.
 */
const liquidGeometry = (r: number, length: number) => {
  const surface = -r + 2 * r * TANK_LEVEL
  const half = Math.acos(surface / r)
  const shape = new Shape()
  // From the surface's right end, around the bottom, back to its left end; the chord closes it.
  shape.absarc(0, 0, r, Math.PI / 2 - half, -3 * Math.PI / 2 + half, true)
  return new ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -length / 2)
}

/**
 * Fuel pump and its tank, drawn like the vehicles: see-through shells, opaque mechanism
 * (supply pipe, pump motor, meter, hose and nozzle). Registers its zone while mounted.
 * About ten meshes and two static colliders.
 */
export const FuelPump = ({ pump }: { pump: LabFuelPump }) => {
  const { position: p, tank } = pump

  useEffect(() => interactionSystem.add(new FuelPumpZone(pump.id, { x: p.x, y: p.y + 1, z: p.z }, pump.rate)), [pump, p])

  const res = useMemo(() => {
    const r = tank.diameter / 2
    // Tank outlet at its bottom, pipe along the ground to the pump base, then up into the motor.
    const outlet = new Vector3(tank.center.x - r * 0.7, tank.center.y - r * 0.7, tank.center.z)
    const pipe = new CatmullRomCurve3(
      [
        outlet,
        new Vector3(outlet.x - 0.3, PIPE_Y, outlet.z),
        new Vector3(p.x + HOUSING.x + 0.2, PIPE_Y, p.z),
        new Vector3(p.x, PIPE_Y, p.z),
        new Vector3(p.x, p.y + 0.35, p.z),
      ],
      false,
      'catmullrom',
      0.1,
    )
    // Hose: from the meter, down in a loop to the nozzle hooked on the west face.
    const hose = new CatmullRomCurve3([
      new Vector3(p.x, p.y + 1.2, p.z + 0.1),
      new Vector3(p.x - HOUSING.x - 0.1, p.y + 1.25, p.z + 0.2),
      new Vector3(p.x - HOUSING.x - 0.25, p.y + 0.5, p.z + 0.15),
      new Vector3(p.x - HOUSING.x - 0.08, p.y + 1, p.z - 0.15),
    ])
    return {
      tankShell: new CylinderGeometry(r, r, tank.length, 24, 1).rotateX(Math.PI / 2),
      fuel: liquidGeometry(r * 0.96, tank.length * 0.98),
      saddle: new BoxGeometry(tank.diameter * 0.8, tank.center.y - r * 0.6, 0.25),
      housing: new BoxGeometry(HOUSING.x * 2, HOUSING.y * 2, HOUSING.z * 2),
      motor: new CylinderGeometry(0.12, 0.12, 0.3, 12).rotateZ(Math.PI / 2),
      meter: new BoxGeometry(0.2, 0.25, 0.3),
      nozzle: new BoxGeometry(0.08, 0.25, 0.08),
      pipe: new TubeGeometry(pipe, 32, PIPE_RADIUS, 6, false),
      hose: new TubeGeometry(hose, 24, 0.025, 5, false),
      shellMat: ghost('#c8d2da'),
      fuelMat: ghost(FUEL_COLOR),
      steel: metal('#5b6168', 0.6),
      pumpMat: metal('#2a6fdb', 0.45),
      hoseMat: metal('#202326', 0.8),
      nozzleMat: metal('#d23c2c', 0.4),
    }
  }, [p, tank])

  useEffect(
    () => () => {
      for (const v of Object.values(res)) v.dispose()
    },
    [res],
  )

  const r = tank.diameter / 2
  const saddleY = (tank.center.y - r * 0.6) / 2
  return (
    <group>
      {/* Endless tank: the fuel fills it, the shell shows through. */}
      <mesh geometry={res.tankShell} material={res.shellMat} position={[tank.center.x, tank.center.y, tank.center.z]} renderOrder={2} />
      <mesh geometry={res.fuel} material={res.fuelMat} position={[tank.center.x, tank.center.y, tank.center.z]} renderOrder={1} />
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={res.saddle} material={res.steel} position={[tank.center.x, saddleY, tank.center.z + (s * tank.length) / 3]} />
      ))}
      <mesh geometry={res.pipe} material={res.steel} />
      <mesh geometry={res.housing} material={res.shellMat} position={[p.x, p.y + HOUSING.y, p.z]} renderOrder={2} />
      <mesh geometry={res.motor} material={res.pumpMat} position={[p.x, p.y + 0.45, p.z]} />
      <mesh geometry={res.meter} material={res.pumpMat} position={[p.x, p.y + 1.2, p.z]} />
      <mesh geometry={res.hose} material={res.hoseMat} />
      <mesh geometry={res.nozzle} material={res.nozzleMat} position={[p.x - HOUSING.x - 0.08, p.y + 1.05, p.z - 0.15]} />
      <RigidBody type="fixed" colliders={false} collisionGroups={STATIC_COLLIDER_GROUPS}>
        <CuboidCollider args={[HOUSING.x, HOUSING.y, HOUSING.z]} position={[p.x, p.y + HOUSING.y, p.z]} />
        <CylinderCollider args={[tank.length / 2, r]} position={[tank.center.x, tank.center.y, tank.center.z]} rotation={[Math.PI / 2, 0, 0]} />
      </RigidBody>
    </group>
  )
}
