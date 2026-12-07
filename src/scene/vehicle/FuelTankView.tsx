import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BoxGeometry, CylinderGeometry, Quaternion, Vector3, type BufferGeometry, type Group, type Mesh } from 'three'
import { FuelXray, type TankVolume, type VehicleUnitId, type VehicleSpec } from '@/game/vehicle'
import { vehicleFuel } from '@/state/vehicleStore'
import { CHASSIS_PARTS, KitGeometries, type KitGeometry } from '@/scene/parts/partsKit'
import { XRAY_RENDER_ORDER, ghost, metal, showXray, xray } from './materials'

const FUEL_COLOR = '#d9a21b'
/** Liquid sits this much inside the shell, so both faces never overlap. */
const INSET = 0.97
const NECK_RADIUS = 0.025
/** The tank's shell seen through the body: this share of the x-ray opacity, so the fuel inside reads. */
const XRAY_SHELL = 0.4

const shellGeometry = (t: TankVolume): BufferGeometry =>
  t.shape === 'box'
    ? new BoxGeometry(t.size.x, t.size.y, t.size.z)
    : new CylinderGeometry(t.size.x / 2, t.size.x / 2, t.size.z, 16, 1).rotateX(Math.PI / 2)

/**
 * The vehicle's fuel tanks, see-through, with the fuel level inside; the filler cap is opaque
 * (the pump zone measures its reach), its neck see-through. The level follows the tank each
 * frame, by scaling one mesh per tank: no geometry rebuilt. `kit` (a drawn vehicle): the kit's opaque tanks
 * instead, without the level (hidden in them), the neck (it would cross the body) nor the cap (the model draws
 * its own filler flap there).
 */
export const FuelTankView = ({ id, spec, kit = false }: { id: VehicleUnitId; spec: VehicleSpec; kit?: boolean }) => (
  <KitGeometries use={kit} names={TANK_PARTS}>
    {(k) => <TankView id={id} spec={spec} kit={k} />}
  </KitGeometries>
)

const TANK_PARTS = { box: CHASSIS_PARTS.tankBox, drum: CHASSIS_PARTS.tankDrum }

const TankView = ({ id, spec, kit }: { id: VehicleUnitId; spec: VehicleSpec; kit?: KitGeometry<keyof typeof TANK_PARTS> }) => {
  const { tanks, filler } = spec.fuel
  const liquids = useRef<(Mesh | null)[]>([])
  /** The fuel seen through the body while it is pumped in (see `FuelXray`). */
  const xrayLiquids = useRef<(Mesh | null)[]>([])
  const xrayRef = useRef<Group>(null)
  const shown = useRef(-1)

  const res = useMemo(() => {
    // Neck: from the filler cap to the top of the first tank.
    const top = new Vector3(tanks[0]!.center.x, tanks[0]!.center.y + tanks[0]!.size.y / 2, tanks[0]!.center.z)
    const cap = new Vector3(filler.x, filler.y, filler.z)
    const neckLength = Math.max(0.01, cap.distanceTo(top))
    return {
      shells: tanks.map(shellGeometry),
      liquids: tanks.map((t) => shellGeometry({ ...t, size: { x: t.size.x * INSET, y: t.size.y * INSET, z: t.size.z * INSET } })),
      neck: new CylinderGeometry(NECK_RADIUS, NECK_RADIUS, neckLength, 6, 1),
      neckMid: cap.clone().add(top).multiplyScalar(0.5),
      // The cylinder stands along +Y: turn it onto the cap-to-tank direction.
      neckQuat: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(cap).normalize()),
      // On a flank, facing sideways; over the tank's top (within its width), lying flat.
      cap:
        Math.abs(cap.x - top.x) < tanks[0]!.size.x / 2 && cap.y >= top.y
          ? new CylinderGeometry(0.05, 0.05, 0.04, 12)
          : new CylinderGeometry(0.05, 0.05, 0.04, 12).rotateZ(Math.PI / 2),
      shellMat: ghost('#c8d2da'),
      fuelMat: ghost(FUEL_COLOR),
      capMat: metal(FUEL_COLOR, 0.4),
      xrayShell: xray('#c8d2da'),
      xrayFuel: xray(FUEL_COLOR),
      xray: new FuelXray(),
      primed: false,
    }
  }, [tanks, filler])

  useEffect(
    () => () => {
      for (const g of [...res.shells, ...res.liquids, res.neck, res.cap, res.shellMat, res.fuelMat, res.capMat, res.xrayShell, res.xrayFuel]) g.dispose()
    },
    [res],
  )

  useFrame((_, delta) => {
    const tank = vehicleFuel[id]
    const share = tank.level / tank.spec.capacity
    const level = res.xray.step(delta, tank.refueled)
    if (xrayRef.current) {
      showXray(xrayRef.current, res.xrayFuel, level, res.primed)
      res.xrayShell.opacity = res.xrayFuel.opacity * XRAY_SHELL
      res.primed = true
    }
    // Only redraw past a visible step.
    if (Math.abs(share - shown.current) < 0.002) return
    shown.current = share
    tanks.forEach((t, i) => {
      for (const m of [liquids.current[i], xrayLiquids.current[i]]) {
        if (!m) continue
        const s = Math.max(share, 0.001)
        m.visible = share > 0
        m.scale.y = s
        // Keep the liquid on the tank floor.
        m.position.y = t.center.y - ((1 - s) * t.size.y * INSET) / 2
      }
    })
  })

  return (
    <group>
      {kit
        ? tanks.map((t, i) => (
            <mesh
              key={i}
              geometry={t.shape === 'box' ? kit.geometry.box : kit.geometry.drum}
              material={kit.material}
              position={[t.center.x, t.center.y, t.center.z]}
              scale={[t.size.x, t.size.y, t.size.z]}
            />
          ))
        : tanks.map((t, i) => (
            <group key={i}>
              <mesh geometry={res.shells[i]} material={res.shellMat} position={[t.center.x, t.center.y, t.center.z]} renderOrder={2} />
              <mesh
                ref={(m) => {
                  liquids.current[i] = m
                }}
                geometry={res.liquids[i]}
                material={res.fuelMat}
                position={[t.center.x, t.center.y, t.center.z]}
                renderOrder={1}
              />
            </group>
          ))}
      {!kit && <mesh geometry={res.neck} material={res.shellMat} position={res.neckMid} quaternion={res.neckQuat} />}
      {!kit && <mesh geometry={res.cap} material={res.capMat} position={[filler.x, filler.y, filler.z]} />}
      {/* Seen through the body while fuel is pumped in: the fuel, then its tank's shell over it. */}
      <group ref={xrayRef}>
        {tanks.map((t, i) => (
          <group key={i}>
            <mesh
              ref={(m) => {
                xrayLiquids.current[i] = m
              }}
              geometry={res.liquids[i]}
              material={res.xrayFuel}
              position={[t.center.x, t.center.y, t.center.z]}
              renderOrder={XRAY_RENDER_ORDER}
            />
            {kit ? (
              <mesh
                geometry={t.shape === 'box' ? kit.geometry.box : kit.geometry.drum}
                material={res.xrayShell}
                position={[t.center.x, t.center.y, t.center.z]}
                scale={[t.size.x, t.size.y, t.size.z]}
                renderOrder={XRAY_RENDER_ORDER + 0.01}
              />
            ) : (
              <mesh geometry={res.shells[i]} material={res.xrayShell} position={[t.center.x, t.center.y, t.center.z]} renderOrder={XRAY_RENDER_ORDER + 0.01} />
            )}
          </group>
        ))}
      </group>
    </group>
  )
}
