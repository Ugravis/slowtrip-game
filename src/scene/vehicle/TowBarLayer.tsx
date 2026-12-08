import { useFrame, useThree } from '@react-three/fiber'
import { useBeforePhysicsStep, useRapier } from '@react-three/rapier'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { CylinderGeometry, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Group, type InstancedMesh } from 'three'
import { inputManager } from '@/game/input'
import { BAR_HALF_SPAN, BAR_MIN } from '@/game/towbar'
import type { VehicleUnitId } from '@/game/vehicle'
import { barLinks, barOffers, checkBars, towBarPhysics, useTowBarStore, type BarOffer } from '@/state/towBarStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { vehicleTowPoints } from '@/state/winchStore'

/** Bars drawn at once; per bar: the cross tube between the feet and two outer tubes (dark), two inner ones (light). */
const MAX_BARS = 8
const OUTERS = 3
const INNERS = 2
/** Tube radii and the outer tubes' length, in meters: the inner ones slide out of them. */
const OUTER_R = 0.035
const INNER_R = 0.026
const CROSS_R = 0.03
const OUTER_LEN = BAR_MIN * 0.6
const OVERLAP = 0.12
/** The ring through the tractor's eye: radius to the tube's center, tube radius. */
const RING_R = 0.055
const RING_TUBE = 0.013
const MAX_DOTS = 16
/** Dots: same size on screen at any distance (a share of the distance, never below DOT_MIN meters), pulsing. */
const DOT_SCALE = 0.009
const DOT_MIN = 0.05
const PULSE_SIZE = 3.2
const PULSE_PERIOD = 1.6
const PULSE_OPACITY = 0.35
/** Pick distance around a dot on screen, in CSS pixels. */
const HIT_PX = { mouse: 30, touch: 48 }
/** Offers are re-checked this often, in seconds. */
const OFFER_PERIOD = 0.2
const UP = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const ONE = new Vector3(1, 1, 1)

interface Props {
  chassisRefs: Record<VehicleUnitId, RefObject<Group | null>>
}

/**
 * Rigid tow bars: hooks the physics up for `towBarPhysics`, checks the bars each step, draws each
 * hooked one (instanced tubes between the vehicles' rendered poses) and, while picking, a pulsing red
 * dot on each towed eye in reach. Picking projects the few dots to the screen: no raycast.
 */
export const TowBarLayer = ({ chassisRefs }: Props) => {
  const { world, rapier } = useRapier()
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const tubes = useRef<InstancedMesh>(null)
  const inners = useRef<InstancedMesh>(null)
  const rings = useRef<InstancedMesh>(null)
  const dots = useRef<InstancedMesh>(null)
  const pulses = useRef<InstancedMesh>(null)
  const offers = useRef<BarOffer[]>([])
  const nextOffer = useRef(0)

  useEffect(() => {
    towBarPhysics.world = world
    towBarPhysics.rapier = rapier
    return () => {
      if (towBarPhysics.world === world) towBarPhysics.world = towBarPhysics.rapier = null
    }
  }, [world, rapier])

  useBeforePhysicsStep((w) => {
    if (barLinks.length > 0) checkBars(w.timestep)
  })

  const res = useMemo(
    () => ({
      tubeGeo: new CylinderGeometry(1, 1, 1, 10, 1),
      ringGeo: new TorusGeometry(RING_R, RING_TUBE, 8, 20),
      dotGeo: new SphereGeometry(1, 10, 8),
      steel: new MeshStandardMaterial({ color: '#75797d', metalness: 0.5, roughness: 0.5 }),
      // The telescopic part, sliding out of the outer tubes: a lighter grey.
      slide: new MeshStandardMaterial({ color: '#b9bdc1', metalness: 0.5, roughness: 0.4 }),
      // Seen through anything: the eye hides under the bumper.
      dotMat: new MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.75, toneMapped: false }),
      pulseMat: new MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true, toneMapped: false }),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const v of Object.values(res)) v.dispose()
    },
    [res],
  )

  const s = useMemo(() => {
    const v = { a: new Vector3(), f: new Vector3(), g: new Vector3(), d: new Vector3(), e: new Vector3(), h: new Vector3(), k: new Vector3(), n: new Vector3(), m: new Matrix4(), q: new Quaternion() }
    /** A tube of radius `r` from `p0` to `p1`, as instance `i` of `mesh`. */
    const tube = (mesh: InstancedMesh, i: number, p0: Vector3, p1: Vector3, r: number): void => {
      v.d.subVectors(p1, p0)
      const len = v.d.length()
      v.q.setFromUnitVectors(UP, v.d.divideScalar(len || 1))
      mesh.setMatrixAt(i, v.m.compose(v.k.addVectors(p0, p1).multiplyScalar(0.5), v.q, v.d.set(r, len, r)))
    }
    /** An arm from foot `p` to the ring's near edge `v.a`: the outer tube from the foot (instance `i` of `outer`), the inner one out of it (`j` of `inner`). */
    const arm = (outer: InstancedMesh, i: number, inner: InstancedMesh, j: number, p: Vector3): void => {
      const len = p.distanceTo(v.a) || 1
      const out = Math.min(OUTER_LEN, len)
      v.e.subVectors(v.a, p).multiplyScalar(out / len).add(p)
      tube(outer, i, p, v.e, OUTER_R)
      v.h.subVectors(v.a, p).multiplyScalar(Math.max(0, out - OVERLAP) / len).add(p)
      tube(inner, j, v.h, v.a, INNER_R)
    }
    return { ...v, tube, arm }
  }, [])

  useFrame(({ clock }) => {
    const { a, f, g, d, m, q, k, n: across } = s
    const tm = tubes.current
    const im = inners.current
    const rm = rings.current
    if (tm && im && rm) {
      let n = 0
      for (const l of barLinks) {
        const tractor = chassisRefs[l.tractor].current
        const towed = chassisRefs[l.towed].current
        if (!tractor || !towed || n >= MAX_BARS) continue
        const eye = vehicleTowPoints[l.tractor][l.tractorEye]!.carrier!.mount
        const foot = vehicleTowPoints[l.towed][l.towedEye]!.carrier!.mount
        towed.localToWorld(f.set(foot.x - BAR_HALF_SPAN, foot.y, foot.z))
        towed.localToWorld(g.set(foot.x + BAR_HALF_SPAN, foot.y, foot.z))
        // The ring threads the eye lying flat, in the plane of the arms (the eye stands upright); the arms meet at its near edge.
        tractor.localToWorld(a.set(eye.x, eye.y, eye.z))
        d.addVectors(f, g).multiplyScalar(0.5).sub(a).normalize()
        across.crossVectors(d, UP).cross(d).normalize()
        q.setFromUnitVectors(Z, across)
        rm.setMatrixAt(n, m.compose(k.copy(d).multiplyScalar(RING_R).add(a), q, ONE))
        a.addScaledVector(d, 2 * RING_R)
        s.tube(tm, n * OUTERS, f, g, CROSS_R)
        s.arm(tm, n * OUTERS + 1, im, n * INNERS, f)
        s.arm(tm, n * OUTERS + 2, im, n * INNERS + 1, g)
        n++
      }
      tm.count = n * OUTERS
      im.count = n * INNERS
      rm.count = n
      tm.instanceMatrix.needsUpdate = true
      im.instanceMatrix.needsUpdate = true
      rm.instanceMatrix.needsUpdate = true
    }

    const dm = dots.current
    const pm = pulses.current
    if (!dm || !pm) return
    if (!useTowBarStore.getState().picking) {
      offers.current.length = 0
      dm.count = 0
      pm.count = 0
      return
    }
    const now = clock.elapsedTime
    if (now >= nextOffer.current) {
      nextOffer.current = now + OFFER_PERIOD
      barOffers(useVehicleStore.getState().active, offers.current)
    }
    const count = Math.min(offers.current.length, MAX_DOTS)
    const phase = (now / PULSE_PERIOD) % 1
    res.pulseMat.opacity = PULSE_OPACITY * (1 - phase)
    const growth = 1 + (PULSE_SIZE - 1) * phase
    q.identity()
    for (let i = 0; i < count; i++) {
      const p = offers.current[i]!.anchor.position
      a.set(p.x, p.y, p.z)
      const size = Math.max(DOT_MIN, a.distanceTo(camera.position) * DOT_SCALE)
      dm.setMatrixAt(i, m.compose(a, q, k.setScalar(size)))
      pm.setMatrixAt(i, m.compose(a, q, k.setScalar(size * growth)))
    }
    dm.count = count
    pm.count = count
    dm.instanceMatrix.needsUpdate = true
    pm.instanceMatrix.needsUpdate = true
  })

  // Picking: the dot nearest the pointer on screen, within reach of a finger or the cursor.
  useEffect(() => {
    const p = new Vector3()
    const nearest = (clientX: number, clientY: number, radius: number): number => {
      const rect = canvas.getBoundingClientRect()
      let best = -1
      let bestD = radius * radius
      const count = Math.min(offers.current.length, MAX_DOTS)
      for (let i = 0; i < count; i++) {
        const c = offers.current[i]!.anchor.position
        p.set(c.x, c.y, c.z).project(camera)
        if (p.z > 1) continue
        const dx = rect.left + ((p.x + 1) / 2) * rect.width - clientX
        const dy = rect.top + ((1 - p.y) / 2) * rect.height - clientY
        const d = dx * dx + dy * dy
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      return best
    }
    const onView = (e: PointerEvent): boolean =>
      e.target === canvas || (e.target instanceof HTMLElement && e.target.classList.contains('touch-look'))
    const onDown = (e: PointerEvent): void => {
      if (!useTowBarStore.getState().picking || !onView(e)) return
      // Mouse captured: aimed with the center dot.
      const rect = canvas.getBoundingClientRect()
      const locked = document.pointerLockElement === canvas || inputManager.softLocked
      const x = locked ? rect.left + rect.width / 2 : e.clientX
      const y = locked ? rect.top + rect.height / 2 : e.clientY
      const i = nearest(x, y, e.pointerType === 'touch' ? HIT_PX.touch : HIT_PX.mouse)
      if (i < 0) return
      e.stopImmediatePropagation()
      e.preventDefault()
      useTowBarStore.getState().pick(offers.current[i]!)
    }
    const onMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') return
      const over = useTowBarStore.getState().picking && onView(e) && !document.pointerLockElement && nearest(e.clientX, e.clientY, HIT_PX.mouse) >= 0
      canvas.style.cursor = over ? 'pointer' : ''
    }
    window.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      canvas.style.cursor = ''
    }
  }, [camera, canvas])

  return (
    <>
      <instancedMesh ref={tubes} args={[res.tubeGeo, res.steel, MAX_BARS * OUTERS]} count={0} frustumCulled={false} castShadow />
      <instancedMesh ref={inners} args={[res.tubeGeo, res.slide, MAX_BARS * INNERS]} count={0} frustumCulled={false} castShadow />
      <instancedMesh ref={rings} args={[res.ringGeo, res.slide, MAX_BARS]} count={0} frustumCulled={false} castShadow />
      <instancedMesh ref={pulses} args={[res.dotGeo, res.pulseMat, MAX_DOTS]} count={0} frustumCulled={false} renderOrder={10} />
      <instancedMesh ref={dots} args={[res.dotGeo, res.dotMat, MAX_DOTS]} count={0} frustumCulled={false} renderOrder={11} />
    </>
  )
}
