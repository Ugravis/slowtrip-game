import { Html, Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Box3, Vector3, type Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { VEHICLES, buildDrivelineLayout, seatBoxes, type Box, type SolidAxleSpec, type VehicleSpec } from '@/game/vehicle'
import { CHASSIS_PARTS, FIFTH_WHEEL, KitPart, beaconParts, mechParts, seatParts, useKit } from '@/scene/parts/partsKit'
import { ChassisFrame } from '@/scene/vehicle/ChassisFrame'
import { springAnchors } from '@/scene/vehicle/SolidAxleRig'
import { MechanismExample } from './MechanismExample'
import './parts.css'

/** Grid pitch and the size every item is scaled to fit, in meters. */
const CELL = 1.8
const FIT = 0.9
/** Assembled parts: bigger, a long one (frame, axle) still reads. */
const FIT_ASSEMBLED = 1.5

/** A family is a part name's first word: one tab each. Then the examples, whole mechanisms as the game assembles them. */
const FAMILIES = ['cockpit', 'hitch', 'recovery', 'beacon', 'mech', 'chassis'] as const
type Family = (typeof FAMILIES)[number]
const EXAMPLES = { pickup: { id: 'pickup', engine: 'v8' }, truck: { id: 'truck', engine: 'inline' } } as const
type Example = keyof typeof EXAMPLES
type Tab = Family | Example
const isExample = (t: Tab): t is Example => t in EXAMPLES

const REFERENCE: VehicleSpec = VEHICLES.pickup.spec
const AXLE = VEHICLES.pickup.spec as SolidAxleSpec

const fitted = (name: string, center: Vec3, size: readonly [number, number, number], tilt = 0) => (
  <KitPart key={name} name={name} position={[center.x, center.y, center.z]} rotation={[tilt, 0, 0]} scale={size} />
)
const fitBox = (name: string, b: Box) => fitted(name, b.center, b.size)

/** A part in several pieces: its pieces (framed on the page) and how the game puts them together, on the drawn pick-up's spec. */
interface Assembly {
  name: string
  pieces: string[]
  node: () => ReactNode
}

const FIFTH_RISER = 0.18

const ASSEMBLIES: Record<Family, Assembly[]> = {
  cockpit: (['bucket', 'bench'] as const).map((v) => ({
    name: `seat_${v}`,
    pieces: seatParts(v),
    node: () => seatBoxes(REFERENCE.cockpit!).map((b, i) => fitted(seatParts(v)[i]!, b.center, [b.size.x, b.size.y, b.size.z], b.tilt)),
  })),
  hitch: [
    {
      name: 'fifth_wheel',
      pieces: [FIFTH_WHEEL.plate, FIFTH_WHEEL.riser],
      node: () => [
        <KitPart key="p" name={FIFTH_WHEEL.plate} />,
        <KitPart key="r" name={FIFTH_WHEEL.riser} position={[0, -0.08 - FIFTH_RISER / 2, 0]} scale={[0.7, FIFTH_RISER, 0.5]} />,
      ],
    },
  ],
  recovery: [],
  beacon: (['dome', 'bar'] as const).map((v) => ({
    name: v,
    pieces: Object.values(beaconParts(v)),
    node: () => Object.values(beaconParts(v)).map((n) => <KitPart key={n} name={n} />),
  })),
  mech: (['v8', 'inline'] as const).map((v) => {
    const names = mechParts(v)
    return {
      name: `engine_${v}`,
      pieces: [names.engine, names.sump, names.gearbox, names.transferCase],
      node: () => {
        const l = buildDrivelineLayout(REFERENCE)
        return [fitBox(names.engine, l.engine), l.sump && fitBox(names.sump, l.sump), fitBox(names.gearbox, l.gearbox), l.transferCase && fitBox(names.transferCase, l.transferCase)]
      },
    }
  }),
  chassis: [
    {
      name: 'solid_axle',
      pieces: [CHASSIS_PARTS.housing, CHASSIS_PARTS.link, CHASSIS_PARTS.springSeat, 'mech_diff'],
      node: () => {
        const h = AXLE.housingHalfExtents
        return [
          <KitPart key="h" name={CHASSIS_PARTS.housing} scale={[h.x * 2, h.y * 2, h.z * 2]} />,
          <KitPart key="d" name="mech_diff" scale={AXLE.diffRadius * 2.1} />,
          <KitPart key="b" name={CHASSIS_PARTS.link} rotation={[0, 0, Math.PI / 2]} scale={[0.035, AXLE.track, 0.035]} />,
          ...[-1, 1].map((side) => (
            <KitPart
              key={side}
              name={CHASSIS_PARTS.springSeat}
              position={[side * AXLE.springSpacing, AXLE.seatY / 2, 0]}
              scale={[0.15, AXLE.seatY + 0.04, 0.15]}
            />
          )),
        ]
      },
    },
    {
      name: 'frame',
      pieces: [CHASSIS_PARTS.rail, CHASSIS_PARTS.crossmember, CHASSIS_PARTS.bracket],
      node: () => <ChassisFrame key="f" spec={AXLE} anchors={springAnchors(AXLE).map((a) => a.top)} kit />,
    },
  ],
}

/** Scales and centers its content into a `size` cube, once drawn. */
const Fit = ({ size: fit = FIT, children }: { size?: number; children: ReactNode }) => {
  const outer = useRef<Group>(null)
  const inner = useRef<Group>(null)
  const done = useRef(false)
  // On the first frame: the kit's meshes are attached by then.
  useFrame(() => {
    if (done.current || !outer.current || !inner.current) return
    done.current = true
    inner.current.updateWorldMatrix(true, true)
    const box = new Box3().setFromObject(inner.current)
    const size = box.getSize(new Vector3())
    const scale = fit / Math.max(size.x, size.y, size.z, 1e-3)
    outer.current.scale.setScalar(scale)
    // Box in world space, the outer group unscaled yet: back to its own space by its position.
    const at = outer.current.getWorldPosition(new Vector3())
    inner.current.position.copy(box.getCenter(new Vector3()).sub(at).negate())
  })
  return (
    <group ref={outer}>
      <group ref={inner}>{children}</group>
    </group>
  )
}

const FRAME_COLOR = '#f0c419'

/** The pieces' names past the words they share (`cockpit_seat_bench_`), to keep the labels short. */
const shortNames = (names: string[]): string[] => {
  const words = names.map((n) => n.split('_'))
  let shared = 0
  while (words.every((w) => w.length > shared + 1 && w[shared] === words[0]![shared])) shared++
  return words.map((w) => w.slice(Math.max(shared, 1)).join('_'))
}

/** One item fitted in its cell, its label under it. */
const Cell = ({ name, node, x, z, size }: { name: string; node: ReactNode; x: number; z: number; size?: number }) => (
  <group position={[x, 0.6, z]}>
    <Fit size={size}>{node}</Fit>
    <Html position={[0, -0.55, 0]} center className="parts-label">
      {name}
    </Html>
  </group>
)

/**
 * One tab's parts: each assembly on its own row, its pieces inside a frame and the assembled part beside it;
 * then the family's other parts in a grid.
 */
const Grid = ({ family }: { family: Family }) => {
  const kit = useKit()
  const assemblies = ASSEMBLIES[family]
  const framed = new Set(assemblies.flatMap((a) => a.pieces))
  const loose = Object.keys(kit)
    .filter((n) => n.startsWith(`${family}_`) && !framed.has(n))
    .sort()
  const columns = Math.max(1, Math.ceil(Math.sqrt(loose.length)), ...assemblies.map((a) => a.pieces.length + 1))
  const rows = assemblies.length + Math.ceil(loose.length / columns)
  const half = CELL / 2 - 0.05
  return (
    <group position={[-((columns - 1) * CELL) / 2, 0, -((rows - 1) * CELL) / 2]}>
      {assemblies.map((a, r) => {
        const z = r * CELL
        const right = (a.pieces.length - 1) * CELL + half
        return (
          <group key={a.name}>
            {shortNames(a.pieces).map((label, i) => (
              <Cell key={a.pieces[i]} name={label} node={<KitPart name={a.pieces[i]!} />} x={i * CELL} z={z} />
            ))}
            <Line
              points={[
                [-half, 0.02, z - half],
                [right, 0.02, z - half],
                [right, 0.02, z + half],
                [-half, 0.02, z + half],
                [-half, 0.02, z - half],
              ]}
              color={FRAME_COLOR}
              lineWidth={1.5}
            />
            <Cell name={`= ${a.name}`} node={a.node()} x={a.pieces.length * CELL + 0.2} z={z} size={FIT_ASSEMBLED} />
          </group>
        )
      })}
      {loose.map((n, i) => (
        <Cell key={n} name={n.slice(family.length + 1)} node={<KitPart name={n} />} x={(i % columns) * CELL} z={(assemblies.length + Math.floor(i / columns)) * CELL} />
      ))}
    </group>
  )
}

/** Puts the camera back where a tab wants it. */
const CameraAt = ({ position }: { position: readonly [number, number, number] }) => {
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    camera.position.set(...position)
    camera.lookAt(0, 0.5, 0)
  }, [camera, position])
  return null
}

const FAMILY_VIEW = [0, 7, 6] as const
const EXAMPLE_VIEW = [3.6, 2.4, 4.4] as const

/** Dev page: the shared parts kit (`public/models/parts.glb`), one tab per family, assembled parts first; then examples. */
export const PartsPage = () => {
  const [tab, setTab] = useState<Tab>('cockpit')
  return (
    <div className="parts-page">
      <header>
        Parts kit <span>parts.glb · Blender parts.blend</span>
        <nav>
          {FAMILIES.map((f) => (
            <button key={f} className={f === tab ? 'on' : ''} onClick={() => setTab(f)}>
              {f}
            </button>
          ))}
          {(Object.keys(EXAMPLES) as Example[]).map((e) => (
            <button key={e} className={`example ${e === tab ? 'on' : ''}`} onClick={() => setTab(e)}>
              {e} mechanism
            </button>
          ))}
        </nav>
      </header>
      <Canvas camera={{ position: [0, 6, 5], fov: 45 }} dpr={[1, 2]}>
        <color attach="background" args={['#2a2d33']} />
        <hemisphereLight args={['#ffffff', '#555555', 1.6]} />
        <directionalLight position={[3, 5, 4]} intensity={1.6} />
        <gridHelper args={[12, 12, '#555', '#3a3d42']} />
        <CameraAt position={isExample(tab) ? EXAMPLE_VIEW : FAMILY_VIEW} />
        <Suspense fallback={null}>{isExample(tab) ? <MechanismExample key={tab} {...EXAMPLES[tab]} /> : <Grid key={tab} family={tab} />}</Suspense>
        <OrbitControls makeDefault target={[0, 0.5, 0]} />
      </Canvas>
    </div>
  )
}
