import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { CylinderGeometry, Matrix4, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type Group, type InstancedMesh } from 'three'
import type { Vec3 } from '@/game/core/math'
import { inputManager } from '@/game/input'
import type { VehicleUnitId } from '@/game/vehicle'
import type { Anchor } from '@/game/winch'
import { useVehicleStore } from '@/state/vehicleStore'
import { reachableAnchors, selectedWinch, winchGround, useWinchStore } from '@/state/winchStore'
import { WinchCables } from './WinchCables'

const MAX_MARKERS = 64
/** Anchor dot size on screen, as a share of its distance to the camera; never below this many meters. */
const DOT_SCALE = 0.009
const DOT_MIN = 0.05
/** Pulse: a ring growing to this many dot sizes and fading, once per period. */
const PULSE_SIZE = 3.2
const PULSE_PERIOD = 1.6
const PULSE_OPACITY = 0.35
/** Dots and the hover line: white, a little see-through. */
const DOT_OPACITY = 0.75
const LINE_OPACITY = 0.5
/** Hover line thickness, as a share of its distance to the camera (like the dots), in meters at least. */
const LINE_SCALE = 0.0022
const LINE_MIN = 0.012
/** Pick distance around a dot on screen, in CSS pixels. */
const HIT_PX = { mouse: 30, touch: 48 }
/** Anchors in reach are re-checked this often, in seconds: each check traces a cable over the ground. */
const REACH_PERIOD = 0.2
const UP = new Vector3(0, 1, 0)
interface Props {
  chassisRefs: Record<VehicleUnitId, RefObject<Group | null>>
  groundAt: (x: number, z: number) => number
}

/**
 * World-space winch visuals: the hooked cables (see `WinchCables`), and while the winch menu picks
 * an anchor, a pulsing white dot on each anchor the cable reaches. Picking projects the few dots
 * to the screen on click or tap (on the center dot while the mouse is captured): no raycast. Also tells the winches which ground cables bend over.
 */
export const WinchLayer = ({ chassisRefs, groundAt }: Props) => {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const dots = useRef<InstancedMesh>(null)
  const pulses = useRef<InstancedMesh>(null)
  const inReach = useRef<Anchor[]>([])
  /**
   * Dot of each anchor in reach, world space: its center at strap height, inside the prop but drawn
   * over it. Fixed while the vehicle moves; only the hooked cable leaves from the strap's edge.
   */
  const dotAt = useRef<Vec3[]>(Array.from({ length: MAX_MARKERS }, () => ({ x: 0, y: 0, z: 0 })))
  const nextReach = useRef(0)
  /** Anchor under the cursor: a line joins its dot to the winch. */
  const hovered = useRef<Anchor | null>(null)

  useEffect(() => {
    winchGround.at = groundAt
    return () => {
      if (winchGround.at === groundAt) winchGround.at = null
    }
  }, [groundAt])

  const res = useMemo(
    () => ({
      dotGeo: new SphereGeometry(1, 10, 8),
      // Seen through anything: the anchor may hide behind a rock or the vehicle.
      dotMat: new MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: DOT_OPACITY, toneMapped: false }),
      lineMat: new MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true, opacity: LINE_OPACITY, toneMapped: false }),
      lineGeo: new CylinderGeometry(1, 1, 1, 6, 1, true),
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

  // Hover line, fairlead to dot: purely informative. A thin cylinder: GL lines are one pixel wide.
  const line = useMemo(() => {
    const l = new Mesh(res.lineGeo, res.lineMat)
    l.frustumCulled = false
    l.renderOrder = 11
    l.visible = false
    return l
  }, [res])

  const scratch = useMemo(
    () => ({
      b: new Vector3(),
      m: new Matrix4(),
      q: new Quaternion(),
      s: new Vector3(),
    }),
    [],
  )

  useFrame(({ clock }) => {
    const { b, m, q, s } = scratch
    const dm = dots.current
    const pm = pulses.current
    if (!dm || !pm) return
    const winch = selectedWinch()
    if (!useWinchStore.getState().selecting || !winch) {
      inReach.current.length = 0
      dm.count = 0
      pm.count = 0
      line.visible = false
      return
    }
    const now = clock.elapsedTime
    if (now >= nextReach.current) {
      nextReach.current = now + REACH_PERIOD
      reachableAnchors(winch, useVehicleStore.getState().active, inReach.current)
    }
    const list = inReach.current
    const count = Math.min(list.length, MAX_MARKERS)
    const phase = (now / PULSE_PERIOD) % 1
    res.pulseMat.opacity = PULSE_OPACITY * (1 - phase)
    const growth = 1 + (PULSE_SIZE - 1) * phase
    q.identity()
    for (let i = 0; i < count; i++) {
      const p = dotAt.current[i]!
      const c = list[i]!.position
      p.x = c.x
      p.y = c.y
      p.z = c.z
      b.set(p.x, p.y, p.z)
      // About the same size on screen at any distance.
      const size = Math.max(DOT_MIN, b.distanceTo(camera.position) * DOT_SCALE)
      dm.setMatrixAt(i, m.compose(b, q, s.setScalar(size)))
      pm.setMatrixAt(i, m.compose(b, q, s.setScalar(size * growth)))
    }
    dm.count = count
    pm.count = count
    dm.instanceMatrix.needsUpdate = true
    pm.instanceMatrix.needsUpdate = true
    const h = hovered.current ? list.indexOf(hovered.current) : -1
    line.visible = h >= 0 && h < count
    if (line.visible) {
      const d = dotAt.current[h]!
      const f = winch.fairlead
      b.set(d.x - f.x, d.y - f.y, d.z - f.z)
      const len = b.length()
      line.quaternion.setFromUnitVectors(UP, b.divideScalar(len || 1))
      line.position.set((f.x + d.x) / 2, (f.y + d.y) / 2, (f.z + d.z) / 2)
      const r = Math.max(LINE_MIN, line.position.distanceTo(camera.position) * LINE_SCALE)
      line.scale.set(r, len, r)
    }
  })

  // Picking: the dot nearest the pointer on screen, within reach of a finger or the cursor.
  useEffect(() => {
    const p = new Vector3()
    const nearest = (clientX: number, clientY: number, radius: number): number => {
      const rect = canvas.getBoundingClientRect()
      let best = -1
      let bestD = radius * radius
      const count = Math.min(inReach.current.length, MAX_MARKERS)
      for (let i = 0; i < count; i++) {
        const d3 = dotAt.current[i]!
        p.set(d3.x, d3.y, d3.z).project(camera)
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
    // Only presses on the 3D view: the canvas, or the touch look layer above it.
    const onView = (e: PointerEvent): boolean =>
      e.target === canvas || (e.target instanceof HTMLElement && e.target.classList.contains('touch-look'))
    const onDown = (e: PointerEvent): void => {
      if (!useWinchStore.getState().selecting || !onView(e)) return
      // Mouse captured: aimed with the center dot.
      const rect = canvas.getBoundingClientRect()
      const locked = document.pointerLockElement === canvas || inputManager.softLocked
      const x = locked ? rect.left + rect.width / 2 : e.clientX
      const y = locked ? rect.top + rect.height / 2 : e.clientY
      const i = nearest(x, y, e.pointerType === 'touch' ? HIT_PX.touch : HIT_PX.mouse)
      if (i < 0) return
      // Taken: no look on touch.
      e.stopImmediatePropagation()
      e.preventDefault()
      useWinchStore.getState().pick(inReach.current[i]!)
    }
    const onMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') return
      const i = useWinchStore.getState().selecting && onView(e) && !document.pointerLockElement ? nearest(e.clientX, e.clientY, HIT_PX.mouse) : -1
      const anchor = i >= 0 ? inReach.current[i]! : null
      if (anchor === hovered.current) return
      hovered.current = anchor
      canvas.style.cursor = anchor ? 'pointer' : ''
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
      <WinchCables chassisRefs={chassisRefs} groundAt={groundAt} />
      <instancedMesh ref={pulses} args={[res.dotGeo, res.pulseMat, MAX_MARKERS]} count={0} frustumCulled={false} renderOrder={10} />
      <instancedMesh ref={dots} args={[res.dotGeo, res.dotMat, MAX_MARKERS]} count={0} frustumCulled={false} renderOrder={11} />
      <primitive object={line} />
    </>
  )
}
