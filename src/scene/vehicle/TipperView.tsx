import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { BoxGeometry, CylinderGeometry, type Group } from 'three'
import type { Vec3 } from '@/game/core/math'
import { bedPoint, type Tipper } from '@/game/mechanism'
import type { BodyVolume, VehicleSpec } from '@/game/vehicle'
import { ShellBoxes } from './BodyShell'
import { HydraulicRam } from './HydraulicRam'
import { metal } from './materials'

const PIN = metal('#8a9096', 0.4)
const LATCH = metal('#e0a030', 0.5)
/** Latch hooks turned this far off the gate once open, radians. */
const LATCH_OPEN = 1.2

/** The body volumes a dump bed tips (its gate's included): the vehicle's shell draws the others. */
export const tippedVolumes = (spec: VehicleSpec): Set<number> => {
  const t = spec.tipper
  return new Set(t ? [...t.body, ...(t.gate ? [t.gate.body] : [])] : [])
}

/**
 * A dump bed (see `Tipper`), chassis space: its volumes tipped about the hinge, its gate swung about its own, the
 * ram between the frame and the bed, the hinge pins across, and the lugs holding the pins to the parts they join.
 * `children` ride in the bed (its load). Transforms are set only when an angle changed: nothing rebuilt, nothing
 * per frame at rest.
 */
export const TipperView = ({ spec, tipper, children }: { spec: VehicleSpec; tipper: Tipper; children?: ReactNode }) => {
  const t = tipper.spec
  const gateSpec = t.gate
  const bed = useMemo(() => t.body.map((i) => spec.body[i]!), [spec, t])
  const gate = useMemo(() => (gateSpec ? [spec.body[gateSpec.body]!] : []), [spec, gateSpec])
  const res = useMemo(() => {
    const tipped = tippedVolumes(spec)
    const frame = spec.body.filter((_, i) => !tipped.has(i))
    const half = Math.max(...bed.map((v) => Math.abs(v.center.x) + v.halfExtents.x))
    const pin = (r: number) => new CylinderGeometry(r, r, half * 2, 12).rotateZ(Math.PI / 2)
    // The bed hinge's brackets, one near each end of its pin, down to the frame.
    const hingeLugs = [-1, 1].map((side) => lugFor(frame, { x: side * (half - 0.25), y: t.hinge.y, z: t.hinge.z }))
    return {
      hinge: pin(t.hinge.radius),
      gateHinge: gateSpec ? pin(gateSpec.hinge.radius) : null,
      latch: new BoxGeometry(0.05, 0.14, 0.1),
      bedLugs: [lugFor(bed, t.ram.rod)],
      frameLugs: [lugFor(frame, t.ram.base), ...hingeLugs],
    }
  }, [spec, bed, t, gateSpec])
  useEffect(
    () => () => {
      res.hinge.dispose()
      res.gateHinge?.dispose()
      res.latch.dispose()
      for (const l of [...res.bedLugs, ...res.frameLugs]) l?.geometry.dispose()
    },
    [res],
  )
  // Latch hooks on the sides' inner faces, over the gate's bottom corners.
  const latches = useMemo(() => {
    const g = gate[0]
    if (!g) return []
    const y = g.center.y - g.halfExtents.y + 0.07
    return [-1, 1].map((side) => ({ x: side * (g.halfExtents.x - 0.03), y, z: g.center.z - g.halfExtents.z - 0.05 }))
  }, [gate])

  const bedRef = useRef<Group>(null)
  const gateRef = useRef<Group>(null)
  const latchRefs = useRef<(Group | null)[]>([])
  const last = useRef({ bed: NaN, gate: NaN, latched: true })
  useFrame(() => {
    const l = last.current
    const g = tipper.gate
    if (bedRef.current && l.bed !== tipper.angle) bedRef.current.rotation.x = l.bed = tipper.angle
    if (g && gateRef.current && l.gate !== g.angle) gateRef.current.rotation.x = -(l.gate = g.angle)
    if (g && l.latched !== g.latched) {
      l.latched = g.latched
      for (const h of latchRefs.current) if (h) h.rotation.x = g.latched ? 0 : -LATCH_OPEN
    }
  })
  const rodAt = useCallback((out: Vec3) => bedPoint(t, tipper.angle, t.ram.rod, out), [t, tipper])

  const h = t.hinge
  const gh = gateSpec?.hinge
  return (
    <group>
      <mesh geometry={res.hinge} material={PIN} position={[0, h.y, h.z]} />
      {res.frameLugs.map((l, i) => l && <mesh key={i} geometry={l.geometry} material={PIN} position={l.center} />)}
      <HydraulicRam spec={t.ram} rodAt={rodAt} />
      {/* Tipped about the hinge: everything in it is placed as with the bed down. */}
      <group ref={bedRef} position={[0, h.y, h.z]}>
        <group position={[0, -h.y, -h.z]}>
          <ShellBoxes volumes={bed} />
          {res.bedLugs.map((l, i) => l && <mesh key={i} geometry={l.geometry} material={PIN} position={l.center} />)}
          {children}
          {gh && res.gateHinge && (
            <>
              <mesh geometry={res.gateHinge} material={PIN} position={[0, gh.y, gh.z]} />
              <group ref={gateRef} position={[0, gh.y, gh.z]}>
                <group position={[0, -gh.y, -gh.z]}>
                  <ShellBoxes volumes={gate} />
                </group>
              </group>
              {latches.map((p, i) => (
                <group
                  key={i}
                  ref={(r) => {
                    latchRefs.current[i] = r
                  }}
                  position={[p.x, p.y, p.z]}
                >
                  {/* Hinged at its front end: turning up lifts its tail off the gate. */}
                  <mesh geometry={res.latch} material={LATCH} position-z={0.05} />
                </group>
              ))}
            </>
          )}
        </group>
      </group>
    </group>
  )
}

/** Longest lug drawn: past it, the pin is taken as hanging in the open (no lug). */
const MAX_LUG = 0.6

/**
 * A lug from `pin` straight to the nearest face of `volumes` along Y or Z (the part it is bolted to), or null when
 * none faces it within `MAX_LUG` (or it sits inside one).
 */
const lugFor = (volumes: readonly BodyVolume[], pin: Vec3): { geometry: BoxGeometry; center: [number, number, number] } | null => {
  let best: { gap: number; axis: 'y' | 'z'; sign: number } | null = null
  for (const v of volumes) {
    if (Math.abs(pin.x - v.center.x) > v.halfExtents.x) continue
    for (const axis of ['y', 'z'] as const) {
      const across = axis === 'y' ? 'z' : 'y'
      if (Math.abs(pin[across] - v.center[across]) > v.halfExtents[across]) continue
      const d = v.center[axis] - pin[axis]
      const gap = Math.abs(d) - v.halfExtents[axis]
      if (gap < 0) return null
      if (gap <= MAX_LUG && (!best || gap < best.gap)) best = { gap, axis, sign: Math.sign(d) }
    }
  }
  if (!best) return null
  const { gap, axis, sign } = best
  const length = gap + 0.04
  const size: [number, number, number] = axis === 'y' ? [0.16, length, 0.12] : [0.16, 0.12, length]
  const center: [number, number, number] = [pin.x, pin.y, pin.z]
  center[axis === 'y' ? 1 : 2] += (sign * gap) / 2
  return { geometry: new BoxGeometry(...size), center }
}
