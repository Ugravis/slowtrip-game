import { useEffect, useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, TorusGeometry, type BufferGeometry, type Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BodyVolume, VehicleTuning } from '@/game/vehicle'
import type { TrailerSpec } from '@/game/trailer'
import { ShellBoxes } from '@/scene/vehicle/BodyShell'
import { ghost, metal } from '@/scene/vehicle/materials'
import { createPanelGeometry } from '@/scene/vehicle/vehicleGeometry'
import { openingHoles, shellPanels } from '@/game/interior'

/** The walls stand this far inside the body shell: their faces never coplanar. */
const WALL_INSET = 0.02

/** A caravan's door leaf: its walls' look. */
export const CARAVAN_LEAF = { color: '#e6e6e6', opacity: 0.28 }

/**
 * Semitrailers' bodywork, drawn like the body shell (visual only): a skirt over each side's wheels,
 * from the wheels' top up to the floor (deep under the tanker's high subframe), and the rear underrun
 * bar carrying the tail lamps, on posts up to the floor.
 */
const trailerBodywork = (spec: TrailerSpec, tuning: VehicleTuning): BodyVolume[] => {
  const first = spec.axles[0]!.z
  const last = spec.axles[spec.axles.length - 1]!.z
  const r = spec.wheelRadius
  const wheelTop = spec.mountHeight - tuning.restLength + r + 0.06
  // The car transporter's fenders, over the wheels outside the rails.
  if (spec.look === 'carRails')
    return [-1, 1].map((side) => ({
      halfExtents: { x: (spec.wheelWidth + 0.1) / 2, y: 0.03, z: r + 0.12 },
      center: { x: (side * spec.track) / 2, y: wheelTop + 0.03, z: (first + last) / 2 },
    }))
  if (spec.look !== 'boxVan' && spec.look !== 'curtain' && spec.look !== 'tanker' && spec.look !== 'flatbed') return []
  const height = Math.max(0.04, -wheelTop)
  const rear = Math.max(...spec.body.map((v) => v.center.z + v.halfExtents.z))
  const lamps = spec.tailLamps
  const out: BodyVolume[] = [-1, 1].map((side) => ({
    halfExtents: { x: (spec.wheelWidth + 0.12) / 2, y: height / 2, z: (last - first + 2 * r + 0.3) / 2 },
    center: { x: (side * spec.track) / 2, y: wheelTop + height / 2, z: (first + last) / 2 },
  }))
  out.push({ halfExtents: { x: lamps.x + 0.1, y: 0.05, z: 0.04 }, center: { x: 0, y: lamps.y, z: rear - 0.04 } })
  for (const side of [-1, 1])
    out.push({ halfExtents: { x: 0.03, y: -lamps.y / 2, z: 0.03 }, center: { x: side * lamps.x * 0.6, y: lamps.y / 2, z: rear - 0.1 } })
  return out
}

/** A carrier's floor: deck plates and the step ramps up to a gooseneck. */
export const DECK_COLOR = '#5a5f66'
/** Deck plates: their thickness, and how far their top rises above the deck volume's (coplanar faces flicker). */
export const PLATE_THICKNESS = 0.02
export const PLATE_LIFT = 0.016

interface Part {
  geometry: BufferGeometry
  material: Material
  position: [number, number, number]
}

/**
 * What tells the trailers apart beyond their body volumes: the coupler (a ball socket, a drawbar eye,
 * a kingpin plate; an adjustable drawbar tilted from its hinge to the eye, set `drawbarOffset` up), the stands (a jockey wheel, landing legs: stowed out of sight while `coupled`), and the
 * body's look (a tarp, a box van's walls, a tank).
 */
export const TrailerParts = ({
  spec,
  tuning,
  coupled,
  drawbarOffset = 0,
}: {
  spec: TrailerSpec
  tuning: VehicleTuning
  coupled: boolean
  drawbarOffset?: number
}) => {
  const bodywork = useMemo(() => trailerBodywork(spec, tuning), [spec, tuning])
  const materials = useMemo(
    () => ({
      steel: metal('#3b3f45', 0.5),
      coupler: metal('#c9ccd1', 0.4),
      tire: metal('#1d1f22', 0.9),
      tarp: ghost('#4f7a4a'),
      walls: ghost('#e6e6e6'),
      curtain: ghost('#c3c9d0'),
      tank: ghost('#c0c6cc'),
      deck: metal(DECK_COLOR, 0.8),
      glass: metal('#2a3440', 0.2),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const m of Object.values(materials)) m.dispose()
    },
    [materials],
  )

  const parts = useMemo(() => {
    const out: Part[] = []
    const c = spec.coupler.mount
    if (spec.coupler.kind === 'ball') out.push({ geometry: new CylinderGeometry(0.05, 0.05, 0.08, 10), material: materials.coupler, position: [c.x, c.y, c.z] })
    else if (spec.coupler.kind === 'hook')
      out.push({ geometry: new TorusGeometry(0.06, 0.018, 6, 14).rotateX(Math.PI / 2), material: materials.coupler, position: [c.x, c.y, c.z] })
    // Gooseneck: a square tube dropping from the upper deck's floor to the socket on the ball, braced
    // under the floor.
    else if (spec.coupler.kind === 'gooseneck') {
      const deck = spec.body.filter((b) => b.center.y - b.halfExtents.y > c.y).map((b) => b.center.y - b.halfExtents.y)
      const height = Math.min(...deck) - c.y
      out.push({
        geometry: mergeGeometries([
          new BoxGeometry(0.12, height, 0.12).translate(0, height / 2 + 0.04, 0).toNonIndexed(),
          new CylinderGeometry(0.07, 0.07, 0.08, 10).toNonIndexed(),
          new BoxGeometry(0.5, 0.06, 0.5).translate(0, height - 0.03, 0.15).toNonIndexed(),
        ])!,
        material: materials.steel,
        position: [c.x, c.y, c.z],
      })
    }
    // Kingpin plate under the nose, the pin hanging from its center into the saddle.
    else
      out.push({
        geometry: mergeGeometries([
          new BoxGeometry(2.2, 0.04, 1.6).translate(0, 0.02, 0.3).toNonIndexed(),
          new CylinderGeometry(0.045, 0.045, 0.09, 10).translate(0, -0.045, 0).toNonIndexed(),
        ])!,
        material: materials.steel,
        position: [c.x, c.y, c.z],
      })

    // A gooseneck's legs hang from the body's floor.
    const top =
      spec.coupler.kind === 'ball' || spec.coupler.kind === 'hook'
        ? c.y
        : spec.coupler.kind === 'gooseneck'
          ? Math.min(...spec.body.map((v) => v.center.y - v.halfExtents.y))
          : 0
    for (const s of spec.stands) {
      const foot = s.center.y - s.halfExtents.y
      const height = top - foot
      // A tube from the drawbar or the floor down to the foot; the jockey wheel's or the leg's pad at its end.
      out.push({ geometry: new BoxGeometry(0.07, height, 0.07).translate(0, -height / 2, 0), material: materials.steel, position: [s.center.x, top, s.center.z] })
      const pad =
        spec.stands.length === 1
          ? new CylinderGeometry(0.09, 0.09, 0.06, 12).rotateZ(Math.PI / 2).translate(0, 0.09, 0)
          : new BoxGeometry(s.halfExtents.x * 2, s.halfExtents.y * 2, s.halfExtents.z * 2).translate(0, s.halfExtents.y, 0)
      out.push({ geometry: pad, material: spec.stands.length === 1 ? materials.tire : materials.steel, position: [s.center.x, foot, s.center.z] })
    }

    const body = spec.body[spec.body.length - 1]!
    const h = body.halfExtents
    const b = body.center
    if (spec.look === 'tarp') out.push({ geometry: new BoxGeometry(h.x * 2 - 0.04, h.y * 1.4, h.z * 2 - 0.04), material: materials.tarp, position: [b.x, b.y + h.y * 0.3, b.z] })
    else if (spec.look === 'boxVan' || spec.look === 'curtain')
      out.push({ geometry: new BoxGeometry(h.x * 2 - 0.04, h.y * 2 - 0.04, h.z * 2 - 0.04), material: spec.look === 'curtain' ? materials.curtain : materials.walls, position: [b.x, b.y, b.z] })
    // A caravan's white walls on every volume, and its windows: the upper deck's front and sides,
    // two along each side of the living box. One merged mesh for the glass.
    else if (spec.look === 'caravan') {
      // Fitted out: one skin over both volumes, open between them (from the room onto the deck) and
      // at the doorway.
      if (spec.interior)
        out.push({ geometry: createPanelGeometry(shellPanels(spec.body, openingHoles(spec.interior)), WALL_INSET), material: materials.walls, position: [0, 0, 0] })
      else
        for (const v of spec.body)
          out.push({
            geometry: new BoxGeometry(v.halfExtents.x * 2 - 0.04, v.halfExtents.y * 2 - 0.04, v.halfExtents.z * 2 - 0.04),
            material: materials.walls,
            position: [v.center.x, v.center.y, v.center.z],
          })
      const [up, live] = spec.body as [BodyVolume, BodyVolume]
      const panes: BufferGeometry[] = [new BoxGeometry(1.4, 0.32, 0.02).translate(0, up.center.y + 0.05, up.center.z - up.halfExtents.z - 0.005)]
      for (const side of [-1, 1]) {
        const x = side * (live.halfExtents.x + 0.005)
        panes.push(new BoxGeometry(0.02, 0.32, 0.8).translate(side * (up.halfExtents.x + 0.005), up.center.y + 0.05, up.center.z - 0.2))
        for (const z of [-0.35, 0.5]) panes.push(new BoxGeometry(0.02, 0.6, 1.1).translate(x, live.center.y + 0.35, live.center.z + z * live.halfExtents.z * 2 * 0.6))
      }
      out.push({ geometry: mergeGeometries(panes.map((p) => p.toNonIndexed()))!, material: materials.glass, position: [0, 0, 0] })
    } else if (spec.look === 'tanker')
      out.push({ geometry: new CylinderGeometry(h.x - 0.05, h.x - 0.05, h.z * 2 - 0.1, 24).rotateX(Math.PI / 2), material: materials.tank, position: [b.x, b.y, b.z] })
    // A carrier's deck plates: what the vehicles drive on, solid. Their top a little above the body
    // shell's (coplanar faces flicker), sunk into it below.
    for (const i of spec.carrier?.deck ?? []) {
      const { halfExtents: d, center: o } = spec.body[i]!
      out.push({
        geometry: new BoxGeometry(d.x * 2 - 0.02, PLATE_THICKNESS, d.z * 2 - 0.02),
        material: materials.deck,
        position: [o.x, o.y + d.y + PLATE_LIFT - PLATE_THICKNESS / 2, o.z],
      })
    }

    return out
  }, [spec, materials])
  useEffect(
    () => () => {
      for (const p of parts) p.geometry.dispose()
    },
    [parts],
  )

  // Adjustable drawbar: hinged where the fixed one ends, its eye moved to the hitch's height.
  const c = spec.coupler.mount
  const fixed = spec.body.find((b) => Math.abs(b.center.z - b.halfExtents.z - c.z) < 0.05)
  const hingeZ = fixed ? fixed.center.z + fixed.halfExtents.z : c.z
  const barLength = Math.hypot(hingeZ - c.z, drawbarOffset)
  const barTilt = Math.atan2(drawbarOffset, hingeZ - c.z)
  const adjustable = spec.coupler.drawbarRange !== undefined && drawbarOffset !== 0

  const standCount = spec.stands.length * 2
  const firstStand = 1
  return (
    <group>
      <ShellBoxes volumes={bodywork} />
      {adjustable && (
        <mesh material={materials.steel} position={[c.x, c.y + drawbarOffset / 2, (hingeZ + c.z) / 2]} rotation-x={barTilt}>
          <boxGeometry args={[0.1, 0.08, barLength]} />
        </mesh>
      )}
      {parts.map((p, i) => {
        const isStand = i >= firstStand && i < firstStand + standCount
        // The coupler (first part) rides on the drawbar's eye.
        const lift = i === 0 ? drawbarOffset : 0
        return (
          <mesh
            key={i}
            visible={!(isStand && coupled)}
            geometry={p.geometry}
            material={p.material}
            position={[p.position[0], p.position[1] + lift, p.position[2]]}
            renderOrder={p.material.transparent ? 1 : 0}
          />
        )
      })}
    </group>
  )
}
