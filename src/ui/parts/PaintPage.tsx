import { Html, OrbitControls, useGLTF } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { Color, DataTexture, DoubleSide, Mesh, MeshStandardMaterial, NearestFilter, RGBAFormat, SRGBColorSpace, Vector3, Box3, type Object3D } from 'three'
import {
  KEY_OF_CELL,
  MOTIFS,
  PALETTE,
  PALETTE_CELLS,
  PIECE_ZONES,
  paintSpecOf,
  paletteUse,
  shownPieces,
  stampMismatch,
  themeLook,
  themesOf,
  zonePieces,
  type Motif,
  type PaintPiece,
  type PaintScheme,
  type PaletteKey,
  type PaletteStamp,
  type ThemeId,
} from '@/game/garage'
import { axleRestOffset, buildWheelSpecs, PROD_IDS, VEHICLES, vehicleUnit, type SolidAxleSpec, type VehicleId } from '@/game/vehicle'
import type { Vec3 } from '@/game/core/math'
import { PARTS_URL, useKit } from '@/scene/parts/partsKit'
import { BODY_MODELS, WHEEL_PARTS } from '@/scene/vehicle/bodyModels'
import { ProvidePaint, usePaintLook } from '@/scene/vehicle/VehiclePaint'
import { ChassisFrame } from '@/scene/vehicle/ChassisFrame'
import { CockpitView } from '@/scene/vehicle/CockpitView'
import { FuelTankView } from '@/scene/vehicle/FuelTankView'
import { VehicleHitch } from '@/scene/vehicle/HitchView'
import { springAnchors } from '@/scene/vehicle/SolidAxleRig'
import { TowPointView } from '@/scene/vehicle/TowPointView'
import { WinchView } from '@/scene/vehicle/WinchView'
import { AssetsNav } from './AssetsNav'
import { CELL, Cell } from './layout'
import './parts.css'

/** The kit's grid: wider than the parts page's, its labels are whole part names. */
const KIT_PITCH = CELL * 1.6

/** The asset's split (one color per zone, as Blender assigns them), the garage's grouping (pieces, motifs on), or its themes as painted in game. */
type Mode = 'zone' | 'piece' | 'theme'
type Tab = VehicleId | 'kit'

const MODE_LABEL: Record<Mode, string> = {
  zone: 'asset zones',
  piece: 'garage pieces',
  theme: 'themes',
}

const ZONES = KEY_OF_CELL.filter((k): k is PaletteKey => k !== undefined)
const MUTED = '#2f3237'
const FIXED = '#5a5d63'

/** Far apart hues (golden angle), two lightnesses in turn: neighbors in the list never look alike. */
const distinct = (i: number): string => `#${new Color().setHSL((i * 0.618034) % 1, 0.75, i % 2 ? 0.62 : 0.45).getHexString()}`
const ZONE_COLOR = Object.fromEntries(ZONES.map((k, i) => [k, distinct(i)])) as Record<PaletteKey, string>
/** Few enough pieces to pick their colors by hand, each far from the others. */
const PIECE_COLOR: Record<PaintPiece, string> = {
  body: '#e6194b',
  upper: '#4363d8',
  accent: '#ffe119',
  cladding: '#3cb44b',
  bumpers: '#f58231',
  rims: '#42d4f4',
  interior: '#911eb4',
  seats: '#f032e6',
  protection: '#bfef45',
  frame: '#9a6324',
  hooks: '#fabed4',
}

/** A zone's debug color: its own, its piece's, or muted when another row is isolated. */
const debugColor = (zone: PaletteKey, mode: Mode, pieces: Map<PaletteKey, PaintPiece>, isolated: string | null): string => {
  const piece = pieces.get(zone)
  const row = mode === 'zone' ? zone : (piece ?? '')
  if (isolated !== null && row !== isolated) return MUTED
  return mode === 'zone' ? ZONE_COLOR[zone] : piece ? PIECE_COLOR[piece] : FIXED
}

/** The debug palette: one flat color per cell, lit (the shape reads), no gloss; one-sided as in game (a hole shows). */
const useDebugMaterial = (mode: Mode, pieces: Map<PaletteKey, PaintPiece>, isolated: string | null) => {
  const { material, texture } = useMemo(() => {
    const texture = new DataTexture(new Uint8Array(PALETTE_CELLS * 4), PALETTE_CELLS, 1, RGBAFormat)
    texture.magFilter = texture.minFilter = NearestFilter
    texture.generateMipmaps = false
    texture.colorSpace = SRGBColorSpace
    return {
      texture,
      material: new MeshStandardMaterial({ map: texture, roughness: 0.9 }),
    }
  }, [])
  const c = new Color()
  for (let cell = 0; cell < PALETTE_CELLS; cell++) {
    const zone = KEY_OF_CELL[cell]
    // A free cell in hot pink: a face reading it is a bug.
    c.set(zone ? debugColor(zone, mode, pieces, isolated) : '#ff00ff').convertLinearToSRGB()
    texture.image.data!.set([c.r * 255, c.g * 255, c.b * 255, 255], cell * 4)
  }
  texture.needsUpdate = true
  useEffect(() => () => (material.dispose(), texture.dispose()), [material, texture])
  return material
}

const GLASS = new MeshStandardMaterial({
  color: '#9fc4dc',
  transparent: true,
  opacity: 0.25,
  depthWrite: false,
  side: DoubleSide,
})

/** What a model's meshes read: vertices per key, and the meshes with strays. */
interface Report {
  keys: Map<PaletteKey, number>
  strays: string[]
  stamp: string | null
}

const reportOf = (meshes: Mesh[], stamp: PaletteStamp | undefined): Report => {
  const keys = new Map<PaletteKey, number>()
  const strays: string[] = []
  for (const m of meshes) {
    const uv = m.geometry.getAttribute('uv')
    if (!uv) continue
    const use = paletteUse(
      Float32Array.from({ length: uv.count }, (_, i) => uv.getX(i)),
      1,
    )
    if (use.stray) strays.push(`${m.name}: ${use.stray} vertices off a key's cell`)
    for (const [k, n] of use.keys) keys.set(k, (keys.get(k) ?? 0) + n)
  }
  return { keys, strays, stamp: stampMismatch(stamp) }
}

const isGlass = (m: Mesh) => (Array.isArray(m.material) ? m.material : [m.material]).every((x) => x.transparent)

const isWheel = (o: Object3D) => (WHEEL_PARTS as readonly string[]).includes(o.name)

/** Each wheel's hub at rest, chassis space, its side (-1 left): the axle hanging at its spring's rest length. */
const wheelHubs = (id: VehicleId): { at: Vec3; side: -1 | 1 }[] => {
  const { spec, tuning } = VEHICLES[id]
  if (spec.kind === 'tracked') return []
  return buildWheelSpecs(spec).map((w) => {
    if (spec.kind !== 'solidAxle') return { at: { ...w.mount, y: w.mount.y - tuning.restLength }, side: w.side }
    const axle = axleRestOffset(spec as SolidAxleSpec, tuning, w.axle)
    return { at: { x: axle.x + w.mount.x, y: axle.y + w.mount.y, z: axle.z + w.mount.z }, side: w.side }
  })
}

/**
 * Puts the model's wheel on every hub, mirrored on the left as the game does; the modeled one stays (hidden) for
 * the counts.
 */
const mountWheels = (root: Object3D, id: VehicleId) => {
  const parts = WHEEL_PARTS.map((n) => root.getObjectByName(n)).filter((o): o is Object3D => o !== undefined)
  for (const { at, side } of wheelHubs(id)) {
    for (const part of parts) {
      const wheel = part.clone()
      wheel.position.set(at.x, at.y, at.z)
      wheel.scale.x *= side < 0 ? -1 : 1
      root.add(wheel)
    }
  }
  for (const part of parts) part.visible = false
}

/** A vehicle's model, every palette face in its debug color, its wheels on. */
const VehicleModel = ({ id, url, material, onReport }: { id: VehicleId; url: string; material: MeshStandardMaterial; onReport: (r: Report) => void }) => {
  const gltf = useGLTF(url)
  const { root, meshes } = useMemo(() => {
    const root = gltf.scene.clone(true)
    const meshes: Mesh[] = []
    root.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return
      const glass = isGlass(o)
      if (!glass) meshes.push(o)
      o.material = glass ? GLASS : material
    })
    mountWheels(root, id)
    return { root, meshes }
  }, [gltf, material, id])
  const stamp = (gltf.parser.json as { asset?: { extras?: { palette?: PaletteStamp } } }).asset?.extras?.palette
  useEffect(() => onReport(reportOf(meshes, stamp)), [meshes, stamp, onReport])
  return <primitive object={root} />
}

/** No simulation on this page: the parts that follow one stand at rest. */
const NO_SIM = { current: null }

/**
 * The kit's parts that stand still, placed as on the vehicle: frame, tank, winches, tow points, hitch, seats and
 * steering wheel; painted with the enclosing materials. The driveline and axles follow the simulation: not here.
 */
const VehicleKit = ({ id }: { id: VehicleId }) => {
  const spec = VEHICLES[id].spec
  const solid = spec.kind === 'solidAxle' ? (spec as SolidAxleSpec) : null
  const anchors = useMemo(() => (solid ? springAnchors(solid).map((a) => a.top) : []), [solid])
  const kit = spec.parts !== undefined
  return (
    <>
      {solid && <ChassisFrame spec={spec} anchors={anchors} kit={kit} />}
      <FuelTankView id={vehicleUnit(id)} spec={spec} kit={kit} />
      {spec.winches?.map((w) => (
        <WinchView key={w.label} spec={w} kit={kit} />
      ))}
      <TowPointView points={spec.towPoints} road={spec.roadLayout !== undefined} kit={kit} />
      <VehicleHitch id={vehicleUnit(id)} kit={kit} />
      <CockpitView id={vehicleUnit(id)} cockpit={spec.cockpit} sim={NO_SIM} parts={spec.parts} />
    </>
  )
}

/** Themes in a grid, this many a row, at full scale: the same gap between models both ways. */
const THEME_COLUMNS = 4
const THEME_GAP = 1.5

/** One theme on a vehicle's model, with the game's own materials (palette, sky reflection, glass); its name in front. */
const ThemeModel = ({ id, theme, x, z, front, withKit }: { id: VehicleId; theme: ThemeId; x: number; z: number; front: number; withKit: boolean }) => {
  const gltf = useGLTF(BODY_MODELS[id]!)
  const look = useMemo(() => themeLook(theme), [theme])
  const materials = usePaintLook(true, look, paintSpecOf(id).scheme)!
  const root = useMemo(() => {
    const root = gltf.scene.clone(true)
    root.traverse((o: Object3D) => {
      if (o instanceof Mesh) o.material = isGlass(o) ? materials.glass : materials.palette
    })
    mountWheels(root, id)
    return root
  }, [gltf, materials, id])
  return (
    <group position={[x, 0, z]}>
      <primitive object={root} />
      {withKit && (
        <ProvidePaint materials={materials}>
          <VehicleKit id={id} />
        </ProvidePaint>
      )}
      <Html position={[0, 0.05, front]} center className="parts-label">
        {theme}
      </Html>
    </group>
  )
}

/** Every theme the vehicle offers, in a grid spaced by the model's own footprint. */
const ThemeRow = ({ id, withKit }: { id: VehicleId; withKit: boolean }) => {
  const themes = themesOf(id)
  const { scene } = useGLTF(BODY_MODELS[id]!)
  const box = useMemo(() => {
    const box = new Box3()
    scene.updateWorldMatrix(true, true)
    scene.traverse((o: Object3D) => {
      if (o instanceof Mesh && !isWheel(o) && !(o.parent && isWheel(o.parent))) box.expandByObject(o)
    })
    return box
  }, [scene])
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const pitch = { x: size.x + THEME_GAP, z: size.z + THEME_GAP }
  const columns = Math.min(themes.length, THEME_COLUMNS)
  const rows = Math.ceil(themes.length / THEME_COLUMNS)
  return (
    <group position={[-((columns - 1) * pitch.x) / 2 - center.x, 0, -((rows - 1) * pitch.z) / 2 - center.z]}>
      {themes.map((t, i) => (
        <ThemeModel key={t} id={id} theme={t} x={(i % THEME_COLUMNS) * pitch.x} z={Math.floor(i / THEME_COLUMNS) * pitch.z} front={box.max.z + 0.35} withKit={withKit} />
      ))}
    </group>
  )
}

/** Every kit part in a grid, in its debug colors. */
const KitGrid = ({ material, onReport }: { material: MeshStandardMaterial; onReport: (r: Report) => void }) => {
  const kit = useKit()
  const { parser } = useGLTF(PARTS_URL)
  const names = Object.keys(kit).sort()
  const columns = Math.ceil(Math.sqrt(names.length))
  useEffect(() => onReport(reportOf(Object.values(kit), (parser.json as { asset?: { extras?: { palette?: PaletteStamp } } }).asset?.extras?.palette)), [kit, parser, onReport])
  return (
    <group position={[-((columns - 1) * KIT_PITCH) / 2, 0, -((Math.ceil(names.length / columns) - 1) * CELL) / 2]}>
      {names.map((n, i) => (
        <Cell key={n} name={n} x={(i % columns) * KIT_PITCH} z={Math.floor(i / columns) * CELL} node={<mesh geometry={kit[n]!.geometry} material={material} />} />
      ))}
    </group>
  )
}

/** One legend row: what it is, its color, how much of the model reads it; a click isolates it. */
const Row = ({
  id,
  label,
  detail,
  color,
  count,
  isolated,
  onPick,
}: {
  id: string
  label: string
  detail: string
  color: string
  count: number
  isolated: string | null
  onPick: (id: string | null) => void
}) => (
  <li className={`${isolated === id ? 'on' : ''} ${count ? '' : 'unused'}`} onClick={() => onPick(isolated === id ? null : id)}>
    <i style={{ background: color }} />
    <b>{label}</b>
    <span>{detail}</span>
    <em>{count || '–'}</em>
  </li>
)

/** Where each view's camera starts. */
const VIEWS: Record<string, [number, number, number]> = { model: [5.5, 3, 6.5], kit: [-2, 13, 12], theme: [0, 24, 6] }

/**
 * Puts the camera back at a view's start when the view changes. The canvas stays mounted: remounting it races the
 * labels' own React roots, and one is lost.
 */
const CameraAt = ({ view }: { view: 'model' | 'kit' | 'theme' }) => {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null
  useEffect(() => {
    camera.position.set(...VIEWS[view]!)
    controls?.target.set(0, 0.8, 0)
    controls?.update()
  }, [view, camera, controls])
  return null
}

/** The kit's own grouping: the default scheme, no motif (the kit is shared by every vehicle). */
const KIT_SPEC = { scheme: PIECE_ZONES, motifs: [] as readonly Motif[] }

/**
 * Dev page: the drawn vehicles and the kit, face by face. Zones: the asset's split, as Blender assigns it. Pieces:
 * what the garage paints together on this vehicle, with its motifs on or off.
 */
export const PaintPage = () => {
  const tabs: Tab[] = [...PROD_IDS.filter((id) => BODY_MODELS[id]), 'kit']
  const [tab, setTab] = useState<Tab>(tabs[0]!)
  const [mode, setMode] = useState<Mode>('piece')
  const [motifs, setMotifs] = useState<readonly Motif[]>([])
  const [isolated, setIsolated] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [withKit, setWithKit] = useState(false)
  const spec: { scheme: PaintScheme; motifs: readonly Motif[] } = tab === 'kit' ? KIT_SPEC : paintSpecOf(tab)
  const on = motifs.filter((m) => spec.motifs.includes(m))
  const pieces = useMemo(() => zonePieces(spec.scheme, on), [spec, on.join()])
  const material = useDebugMaterial(mode === 'zone' ? 'zone' : 'piece', pieces, isolated)
  const debugPaint = useMemo(() => ({ palette: material, glass: GLASS }), [material])
  const count = (zones: readonly PaletteKey[]) => zones.reduce((n, k) => n + (report?.keys.get(k) ?? 0), 0)
  const zonesOf = (p: PaintPiece) => ZONES.filter((z) => pieces.get(z) === p)
  const fixed = ZONES.filter((z) => !pieces.has(z))
  const listed = tab === 'kit' ? [...new Set(pieces.values())] : shownPieces(tab, on)
  // The kit has no themes: shared by every vehicle, it takes the vehicle's.
  const shown: Mode = tab === 'kit' && mode === 'theme' ? 'piece' : mode
  const pick = (t: Tab) => t !== tab && (setTab(t), setReport(null), setIsolated(null))
  const toggle = (m: Motif) => (setMotifs((all) => (all.includes(m) ? all.filter((x) => x !== m) : [...all, m])), setIsolated(null))
  return (
    <div className="parts-page paint-page">
      <header>
        <AssetsNav at="paint" />
        <span>palette.json · cells read by each face</span>
        <nav>
          {tabs.map((t) => (
            <button key={t} className={t === tab ? 'on' : ''} onClick={() => pick(t)}>
              {t}
            </button>
          ))}
          {(['zone', 'piece', 'theme'] as const)
            .filter((m) => m !== 'theme' || tab !== 'kit')
            .map((m) => (
              <button key={m} className={`example ${m === shown ? 'on' : ''}`} onClick={() => (setMode(m), setIsolated(null))}>
                {MODE_LABEL[m]}
              </button>
            ))}
          {shown === 'piece' &&
            spec.motifs.map((m) => (
              <button key={m} className={`example ${on.includes(m) ? 'on' : ''}`} onClick={() => toggle(m)}>
                motif {m}
              </button>
            ))}
          {tab !== 'kit' && (
            <label className="paint-toggle">
              <input type="checkbox" checked={withKit} onChange={(e) => setWithKit(e.target.checked)} /> kit parts
            </label>
          )}
        </nav>
      </header>
      {shown !== 'theme' && (
        <aside className="paint-legend">
          {report && (report.stamp || report.strays.length > 0) && (
            <div className="paint-alert">
              {report.stamp && <p>Re-export: {report.stamp}</p>}
              {report.strays.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </div>
          )}
          <ul>
            {shown === 'piece'
              ? listed.map((p) => <Row key={p} id={p} label={p} detail={zonesOf(p).join(', ')} color={PIECE_COLOR[p]} count={count(zonesOf(p))} isolated={isolated} onPick={setIsolated} />)
              : ZONES.map((z) => (
                  <Row
                    key={z}
                    id={z}
                    label={z}
                    detail={`cell ${PALETTE[z].cell} · ${pieces.get(z) ?? 'fixed'}${Object.values(MOTIFS).some((m) => m.zones.includes(z)) ? ' · motif' : ''}`}
                    color={ZONE_COLOR[z]}
                    count={count([z])}
                    isolated={isolated}
                    onPick={setIsolated}
                  />
                ))}
            {shown === 'piece' && <Row id="" label="fixed" detail={fixed.join(', ')} color={FIXED} count={count(fixed)} isolated={isolated} onPick={setIsolated} />}
          </ul>
          <p className="paint-note">Counts: vertices. Glass: own material (tint), drawn see-through. One-sided as in game: a hole is a face turned the wrong way. Pink: a free cell, a bug.</p>
        </aside>
      )}
      <Canvas camera={{ fov: 45 }} dpr={[1, 2]}>
        <CameraAt view={tab === 'kit' ? 'kit' : shown === 'theme' ? 'theme' : 'model'} />
        <color attach="background" args={['#2a2d33']} />
        <hemisphereLight args={['#ffffff', '#555555', 1.4]} />
        <directionalLight position={[3, 5, 4]} intensity={1.4} />
        <directionalLight position={[-4, 2, -5]} intensity={0.6} />
        <gridHelper args={[12, 12, '#555', '#3a3d42']} />
        <Suspense fallback={null}>
          {tab === 'kit' ? (
            <KitGrid material={material} onReport={setReport} />
          ) : shown === 'theme' ? (
            <ThemeRow id={tab} withKit={withKit} />
          ) : (
            <>
              <VehicleModel id={tab} url={BODY_MODELS[tab]!} material={material} onReport={setReport} />
              {withKit && (
                <ProvidePaint materials={debugPaint}>
                  <VehicleKit id={tab} />
                </ProvidePaint>
              )}
            </>
          )}
        </Suspense>
        <OrbitControls makeDefault target={[0, 0.8, 0]} />
      </Canvas>
    </div>
  )
}
