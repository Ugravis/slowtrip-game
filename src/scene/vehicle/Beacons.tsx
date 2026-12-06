import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Color, MeshBasicMaterial, Vector3, type BufferGeometry, type Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { BEACON_SPEED, beaconFlash, type Beacon, type BeaconPart } from '@/game/vehicle'
import { beaconParts, useKit } from '@/scene/parts/partsKit'

const DOME_RADIUS = 0.075
const DOME_HEIGHT = 0.14
const BASE_HEIGHT = 0.04

const AMBER = new Color('#ff9a1a')
const UNLIT = new Color('#5a3208')
const FLASH = new Color('#fff0c8')
const TURN = 2 * Math.PI
const viewer = new Vector3()

/**
 * Rotating amber beacons at `points` (chassis space): a dome with a reflector turning inside, flashing the
 * dome as it faces the camera. No light is cast. Lit while `beacon` is on.
 */
type BeaconProps = { points: readonly Vec3[]; beacon: Beacon }

/** The kit's base and lens (anchored on the mount, lens up), the game's materials kept: the lens flashes. */
const KitBeacons = ({ variant, ...props }: BeaconProps & { variant: BeaconPart }) => {
  const kit = useKit()
  const names = beaconParts(variant)
  return <BeaconsView {...props} geometry={{ base: kit[names.base]?.geometry, lens: kit[names.lens]?.geometry }} />
}

/** Rotating beacons; a drawn vehicle's `kit` variant: the kit's shapes (the game's while it loads). */
export const Beacons = ({ kit, ...props }: BeaconProps & { kit?: BeaconPart }) =>
  kit ? (
    <Suspense fallback={<BeaconsView {...props} />}>
      <KitBeacons {...props} variant={kit} />
    </Suspense>
  ) : (
    <BeaconsView {...props} />
  )

const BeaconsView = ({ points, beacon, geometry }: BeaconProps & { geometry?: { base?: BufferGeometry; lens?: BufferGeometry } }) => {
  const mats = useMemo(
    () => ({
      base: new MeshBasicMaterial({ color: '#1f2124' }),
      dome: new MeshBasicMaterial({ color: UNLIT, transparent: true, opacity: 0.8 }),
      reflector: new MeshBasicMaterial({ color: FLASH }),
    }),
    [],
  )
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  const mounts = useRef<(Group | null)[]>([])
  const rotors = useRef<(Group | null)[]>([])
  const angle = useRef(0)
  const lit = useRef<boolean | null>(null)

  useFrame(({ camera }, dt) => {
    const on = beacon.on
    if (on !== lit.current) {
      lit.current = on
      for (const r of rotors.current) if (r) r.visible = on
      if (!on) mats.dome.color.copy(UNLIT)
    }
    if (!on) return
    angle.current = (angle.current + dt * BEACON_SPEED * TURN) % TURN
    for (const r of rotors.current) if (r) r.rotation.y = angle.current
    // The flash as seen from the camera, by the first beacon: they stand close together.
    const mount = mounts.current[0]
    if (!mount) return
    mount.worldToLocal(viewer.copy(camera.position))
    mats.dome.color.lerpColors(AMBER, FLASH, beaconFlash(angle.current, Math.atan2(viewer.x, viewer.z)))
  })

  return (
    <group>
      {points.map((p, i) => (
        <group
          key={i}
          position={[p.x, p.y, p.z]}
          ref={(g) => {
            mounts.current[i] = g
          }}
        >
          {geometry?.base ? (
            <mesh material={mats.base} geometry={geometry.base} />
          ) : (
            <mesh material={mats.base} position-y={BASE_HEIGHT / 2}>
              <cylinderGeometry args={[DOME_RADIUS + 0.01, DOME_RADIUS + 0.015, BASE_HEIGHT, 14]} />
            </mesh>
          )}
          {geometry?.lens ? (
            <mesh material={mats.dome} geometry={geometry.lens} />
          ) : (
            <mesh material={mats.dome} position-y={BASE_HEIGHT + DOME_HEIGHT / 2}>
              <cylinderGeometry args={[DOME_RADIUS * 0.85, DOME_RADIUS, DOME_HEIGHT, 14]} />
            </mesh>
          )}
          {/* Turned to `angle` about the vertical: it faces +Z at 0. */}
          <group
            position-y={BASE_HEIGHT + DOME_HEIGHT / 2}
            visible={false}
            ref={(g) => {
              rotors.current[i] = g
            }}
          >
            <mesh material={mats.reflector} position-z={-0.02}>
              <boxGeometry args={[DOME_RADIUS * 1.4, DOME_HEIGHT * 0.6, 0.008]} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  )
}
