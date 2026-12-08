import type { ImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-compat'
import { create } from 'zustand'
import type { Vec3 } from '@/game/core/math'
import { rotateByQuat } from '@/game/core/math'
import { BAR_BREAK_RISE, barFits, barStops, createBarJoint, createBarStops, outward, toChassis, type BarEnd, type Flat } from '@/game/towbar'
import type { JointApi } from '@/game/trailer'
import { VEHICLE_UNITS, bodyBounds, type VehicleUnitId } from '@/game/vehicle'
import type { Anchor } from '@/game/winch'
import { useDebugStore } from './debugStore'
import { vehicleSpecs } from './liveSpecs'
import { usePlayerStore } from './playerStore'
import { useVehicleStore } from './vehicleStore'
import { useWinchStore, vehicleChassis, vehicleTowPoints, winchTowing } from './winchStore'

/** A rigid tow bar hooked between two vehicles. */
export interface BarLink {
  tractor: VehicleUnitId
  towed: VehicleUnitId
  /** Tow points the bar holds (indices in each spec's `towPoints`): the apex's, then the feet's. */
  tractorEye: number
  towedEye: number
  /** Face of the towed vehicle the feet stand under. */
  end: BarEnd
  /**
   * Where the apex sits, in the towed chassis' space: off the axis when hooked askew (arms set to
   * different lengths), brought back onto it as the vehicles roll (see `checkBars`), then held there.
   */
  apex: Vec3
  /** The apex is back on the towed vehicle's axis: the arms are locked even. */
  aligned: boolean
  joint: ImpulseJoint
  /** Ropes keeping the tractor's body off the arms (see `barStops`). */
  stops: ImpulseJoint[]
  /** The chassis the joint holds: a rebuilt simulation leaves it behind. */
  bodies: readonly [RigidBody, RigidBody]
}

/** A bar the active vehicle could hook: the towed eye's anchor (its dot), and the eye the apex takes. */
export interface BarOffer {
  anchor: Anchor
  towed: VehicleUnitId
  towedEye: number
  end: BarEnd
  tractorEye: number
}

/** The physics world joints are made in: set by the scene. */
export const towBarPhysics: { world: World | null; rapier: JointApi | null } = { world: null, rapier: null }

/** Hooked bars. Kept across hot updates: their joints live in the world. */
export const barLinks: BarLink[] = import.meta.hot?.data.barLinks ?? []
if (import.meta.hot) import.meta.hot.data.barLinks = barLinks

const isEnd = (label: string): label is BarEnd => label === 'front' || label === 'rear'

/** Whether vehicle `id` is on a bar, either end. */
export const barLinked = (id: VehicleUnitId): boolean => barLinks.some((l) => l.tractor === id || l.towed === id)

/** The bar towing vehicle `id`, if any. */
export const barTowing = (id: VehicleUnitId): BarLink | undefined => barLinks.find((l) => l.towed === id)

const eyeAt = { x: 0, y: 0, z: 0 }
const local = { x: 0, y: 0, z: 0 }

/** Where tractor eye `eye` stands in towed vehicle `towed`'s space, written into `out`; null off the map. */
const apexIn = (tractor: VehicleUnitId, eye: number, towed: VehicleUnitId, out: Vec3): Vec3 | null => {
  const body = vehicleChassis[towed]
  if (!body || !vehicleChassis[tractor]) return null
  const p = vehicleTowPoints[tractor][eye]!.position
  eyeAt.x = p.x
  eyeAt.y = p.y
  eyeAt.z = p.z
  return toChassis(eyeAt, body.translation(), body.rotation(), out)
}

/** The tow point's current mount in its chassis (a slewing house moves it). */
const mountOf = (vehicle: VehicleUnitId, eye: number): Vec3 => vehicleTowPoints[vehicle][eye]!.carrier!.mount

/**
 * The tractor eye a bar from `towed`'s eye `towedEye` reaches, the nearest when both do: facing each
 * other, within the bar's reach seen from either vehicle. -1 when none.
 */
const tractorEyeFor = (tractor: VehicleUnitId, towed: VehicleUnitId, towedEye: number, end: BarEnd): number => {
  const tractorBody = vehicleChassis[tractor]
  if (!tractorBody) return -1
  const p = vehicleTowPoints[towed][towedEye]!.position
  const busy = new Set(barLinks.filter((l) => l.tractor === tractor).map((l) => l.tractorEye))
  let best = -1
  let bestD = Infinity
  vehicleSpecs[tractor].towPoints.forEach((spec, i) => {
    if (!isEnd(spec.label) || busy.has(i)) return
    // The rear eye stays free for a coupled trailer's drawbar.
    if (spec.label === 'rear' && winchTowing.trailerOf(tractor)) return
    const apex = apexIn(tractor, i, towed, local)
    if (!apex || !barFits(mountOf(towed, towedEye), end, apex)) return
    const back = toChassis(p, tractorBody.translation(), tractorBody.rotation(), local)
    if (!barFits(mountOf(tractor, i), spec.label, back)) return
    const d = Math.hypot(back.x - mountOf(tractor, i).x, back.z - mountOf(tractor, i).z)
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return best
}

/** Bars the active vehicle `tractor` could hook now, written into `out`: one per free towed eye in reach. */
export const barOffers = (tractor: VehicleUnitId, out: BarOffer[]): number => {
  out.length = 0
  for (const towed of VEHICLE_UNITS) {
    if (towed === tractor || !vehicleChassis[towed] || barLinked(towed)) continue
    vehicleSpecs[towed].towPoints.forEach((spec, j) => {
      if (!isEnd(spec.label)) return
      const i = tractorEyeFor(tractor, towed, j, spec.label)
      if (i >= 0) out.push({ anchor: vehicleTowPoints[towed][j]!, towed, towedEye: j, end: spec.label, tractorEye: i })
    })
  }
  return out.length
}

const removeJoint = (link: BarLink): void => {
  const world = towBarPhysics.world
  if (!world) return
  for (const j of [link.joint, ...link.stops]) if (world.getImpulseJoint(j.handle)) world.removeImpulseJoint(j, true)
}

const ORIGIN = { x: 0, y: 0, z: 0 }
const axis = { x: 0, y: 0, z: 0 }

/** Tractor axis `dir` (its space) in the towed chassis' plane, flattened. */
const axisIn = (tractor: RigidBody, towed: RigidBody, dir: { x: number; y: number; z: number }): Flat => {
  rotateByQuat(tractor.rotation(), dir, axis)
  toChassis(axis, ORIGIN, towed.rotation(), axis)
  const n = Math.hypot(axis.x, axis.z) || 1
  return { x: axis.x / n, z: axis.z / n }
}

const unlink = (i: number): void => {
  removeJoint(barLinks[i]!)
  barLinks.splice(i, 1)
  useTowBarStore.setState((s) => ({ version: s.version + 1 }))
}

/** Takes off every bar on vehicle `id`: it is being moved away. */
export const detachBarsOn = (id: VehicleUnitId): void => {
  for (let i = barLinks.length - 1; i >= 0; i--) if (barLinks[i]!.tractor === id || barLinks[i]!.towed === id) unlink(i)
}

/** The vehicle towed behind `tractor` on a bar: on its rear eye first. */
export const towedBehind = (tractor: VehicleUnitId): BarLink | undefined => {
  let found: BarLink | undefined
  for (const l of barLinks) {
    if (l.tractor !== tractor) continue
    if (vehicleSpecs[tractor].towPoints[l.tractorEye]!.label === 'rear') return l
    found ??= l
  }
  return found
}

/** Stop ropes for a bar from the poses now (see `barStops`), the apex at `apex`. */
const stopsFor = (tractor: VehicleUnitId, eye: number, towed: VehicleUnitId, towedEye: number, apex: Vec3): ImpulseJoint[] => {
  const { world, rapier } = towBarPhysics
  const tractorBody = vehicleChassis[tractor]
  const towedBody = vehicleChassis[towed]
  if (!world || !rapier || !tractorBody || !towedBody) return []
  const b = bodyBounds(vehicleSpecs[tractor])
  const towedBounds = bodyBounds(vehicleSpecs[towed])
  const stops = barStops(
    {
      eye: mountOf(towed, towedEye),
      apex,
      tractorEye: mountOf(tractor, eye),
      footprint: { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z },
      axisX: axisIn(tractorBody, towedBody, { x: 1, y: 0, z: 0 }),
      axisZ: axisIn(tractorBody, towedBody, { x: 0, y: 0, z: 1 }),
    },
    outward(vehicleSpecs[tractor].towPoints[eye]!.label as BarEnd),
    Math.min(-towedBounds.min.x, towedBounds.max.x),
  )
  return createBarStops(world, rapier, towedBody, tractorBody, stops)
}

/** Sideways the apex comes back toward the axis, per meter the towed vehicle rolls. */
const ALIGN_RATE = 0.1
/** Off the axis by less than this, in meters, the apex is on it. */
const ALIGNED = 0.005
/** The stops are set again once aligned only with the vehicles folded less than this, in radians: slack ropes. */
const ALIGN_FOLD = 0.35

/** Brings an askew bar's apex back toward the towed vehicle's axis as it rolls; once there, sets its stops for the even bar. */
const align = (l: BarLink, dt: number): void => {
  const v = l.bodies[0].linvel()
  const eyeX = mountOf(l.towed, l.towedEye).x
  const off = l.apex.x - eyeX
  const step = Math.min(Math.abs(off), Math.hypot(v.x, v.z) * dt * ALIGN_RATE)
  if (step <= 0) return
  if (Math.abs(off) - step < ALIGNED) {
    // Locked even only once the vehicles run nearly in line: the new stops start slack.
    if (Math.abs(axisIn(l.bodies[1], l.bodies[0], { x: 0, y: 0, z: 1 }).x) > Math.sin(ALIGN_FOLD)) return
    l.apex.x = eyeX
    l.aligned = true
    const world = towBarPhysics.world
    for (const j of l.stops) if (world?.getImpulseJoint(j.handle)) world.removeImpulseJoint(j, true)
    l.stops = stopsFor(l.tractor, l.tractorEye, l.towed, l.towedEye, l.apex)
  } else l.apex.x -= Math.sign(off) * step
  l.joint.setAnchor1(l.apex)
}

/**
 * Once per physics step: a bar whose vehicle was rebuilt is gone with its chassis; one wrenched too far
 * up or down (a vehicle falling off a ledge) comes off; an askew one straightens as it rolls.
 */
export const checkBars = (dt: number): void => {
  for (let i = barLinks.length - 1; i >= 0; i--) {
    const l = barLinks[i]!
    if (vehicleChassis[l.towed] !== l.bodies[0] || vehicleChassis[l.tractor] !== l.bodies[1]) {
      unlink(i)
      continue
    }
    const at = apexIn(l.tractor, l.tractorEye, l.towed, local)
    if (!at || Math.abs(at.y - mountOf(l.towed, l.towedEye).y) > BAR_BREAK_RISE) unlink(i)
    else if (!l.aligned) align(l, dt)
  }
}

interface TowBarState {
  /** Picking a towed eye: the ones in reach show up as white dots. */
  picking: boolean
  /** Bumped whenever a bar is hooked or taken off. */
  version: number
  /** Opens or cancels the picking. */
  togglePicking: () => void
  /** Hooks the bar the offer describes, if it still fits. */
  pick: (offer: BarOffer) => void
  /** Takes off the bars on the active vehicle. */
  detachActive: () => void
}

export const useTowBarStore = create<TowBarState>()((set, get) => ({
  picking: false,
  version: 0,
  togglePicking: () => {
    const picking = !get().picking
    // One picking at a time: the winch's ends.
    if (picking) useWinchStore.getState().close()
    set({ picking })
  },
  pick: (offer) => {
    const { world, rapier } = towBarPhysics
    const tractor = useVehicleStore.getState().active
    const towedBody = vehicleChassis[offer.towed]
    const tractorBody = vehicleChassis[tractor]
    if (!world || !rapier || !towedBody || !tractorBody || barLinked(offer.towed)) return
    // Things moved since the dots were placed: fit again.
    const eye = tractorEyeFor(tractor, offer.towed, offer.towedEye, offer.end)
    if (eye < 0) return
    const apex = { ...apexIn(tractor, eye, offer.towed, local)! }
    const joint = createBarJoint(world, rapier, towedBody, apex, tractorBody, mountOf(tractor, eye))
    const aligned = Math.abs(apex.x - mountOf(offer.towed, offer.towedEye).x) < ALIGNED
    const stops = stopsFor(tractor, eye, offer.towed, offer.towedEye, apex)
    const link: BarLink = { tractor, towed: offer.towed, tractorEye: eye, towedEye: offer.towedEye, end: offer.end, apex, aligned, joint, stops, bodies: [towedBody, tractorBody] }
    barLinks.push(link)
    set((s) => ({ picking: false, version: s.version + 1 }))
  },
  detachActive: () => {
    detachBarsOn(useVehicleStore.getState().active)
    set({ picking: false })
  },
}))

// Another vehicle, out of the seat, another view: the picking ends. A hooked bar stays hooked.
const offVehicle = useVehicleStore.subscribe((s, prev) => {
  if (s.active !== prev.active) useTowBarStore.setState({ picking: false })
})
const offPlayer = usePlayerStore.subscribe((s, prev) => {
  if (s.mode !== prev.mode) useTowBarStore.setState({ picking: false })
})
const offCamera = useDebugStore.subscribe((s, prev) => {
  if (s.cameraMode !== prev.cameraMode) useTowBarStore.setState({ picking: false })
})
// The winch starts picking an anchor: the bar's picking ends.
const offWinch = useWinchStore.subscribe((s, prev) => {
  if (s.selecting && !prev.selecting) useTowBarStore.setState({ picking: false })
})
import.meta.hot?.dispose(() => {
  offWinch()
  offVehicle()
  offPlayer()
  offCamera()
})
