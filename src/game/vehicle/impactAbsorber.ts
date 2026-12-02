import type { Collider, RigidBody, SdpMatrix3, TempContactManifold, Vector, World } from '@dimforge/rapier3d-compat'

/**
 * Hard-part contacts (body panels, axle housings) against the static world, corrected after each
 * world step. The solver treats them as rigid and lossless in every direction it does not stop,
 * which a vehicle is not:
 * - Inelastic: a contact never makes its point separate faster than it would have without it
 *   (gravity and suspension alone). The solver's penetration recovery otherwise kicks the part
 *   away from the obstacle like a restitution. Sliding along the obstacle is left untouched.
 * - Crumple (body panels only): a crash, i.e. a normal approach faster than `CRASH_SPEED`, spends
 *   energy deforming the panels on top of what the solver already removes. The body keeps its
 *   direction of motion (it still slides or climbs where the obstacle sends it), only slower.
 * - Carrier (solid axles): the joint relays the hit to the chassis within the same solve, so the
 *   chassis gets the same inelastic correction at the contact point: a housing striking a rock
 *   stops the vehicle instead of throwing it back.
 * Plain module: Rapier objects are passed in, never created.
 */

/** Normal approach speed below which a touch is a scrape: no energy lost to deformation (m/s). */
export const CRASH_SPEED = 1.5
/** Energy absorbed by the panels, relative to the kinetic energy of the approach beyond `CRASH_SPEED`. */
export const CRUMPLE = 1
/** Separation speed the solver may still use to push a part out of an obstacle (m/s). */
export const RECOVERY_SPEED = 0.2

interface V3 {
  x: number
  y: number
  z: number
}

const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const mulSym = (m: SdpMatrix3, v: V3): V3 => ({
  x: m.m11 * v.x + m.m12 * v.y + m.m13 * v.z,
  y: m.m12 * v.x + m.m22 * v.y + m.m23 * v.z,
  z: m.m13 * v.x + m.m23 * v.y + m.m33 * v.z,
})

/** Velocity of a body point offset by `r` from the center of mass. */
/** Mass `body` opposes to an impulse along `n` at offset `r` from its center of mass. */
const effectiveMass = (body: RigidBody, invInertia: SdpMatrix3, r: V3, n: V3): number => {
  const rn = cross(r, n)
  return 1 / (body.invMass() + dot(rn, mulSym(invInertia, rn)))
}

const pointVelocity = (lin: V3, ang: V3, r: V3): V3 => {
  const w = cross(ang, r)
  return { x: lin.x + w.x, y: lin.y + w.y, z: lin.z + w.z }
}

export class ImpactAbsorber {
  private lin: V3 = { x: 0, y: 0, z: 0 }
  private ang: V3 = { x: 0, y: 0, z: 0 }
  private carrierLin: V3 = { x: 0, y: 0, z: 0 }
  private carrierAng: V3 = { x: 0, y: 0, z: 0 }
  private gravityStep: V3 = { x: 0, y: 0, z: 0 }
  // Per-step scratch, read by the callbacks below (created once: no closure per step).
  private world: World | null = null
  private collider: Collider | null = null
  private com: V3 = { x: 0, y: 0, z: 0 }
  private invInertia: SdpMatrix3 | null = null
  private severity = 0
  private crashMass = 0
  /** Crash energy of the last step, per kg of this body (J/kg): 0 for scrapes. Read for damage. */
  crashEnergy = 0
  /** Fastest normal approach onto the static world in the last step, crash or scrape (m/s). Read for damage. */
  knockSpeed = 0

  /** `crumple`: the part deforms on crashes (body panels), else it is only made inelastic. */
  constructor(
    private readonly body: RigidBody,
    private readonly crumple: boolean,
    /** Body this part is jointed to (the chassis of a solid axle): corrected at the same contacts. */
    private readonly carrier: RigidBody | null = null,
  ) {}

  /** Call once the step's own impulses are applied, right before the world steps. */
  capture(world: World, dt: number): void {
    const v = this.body.linvel()
    const w = this.body.angvel()
    this.lin = { x: v.x, y: v.y, z: v.z }
    this.ang = { x: w.x, y: w.y, z: w.z }
    if (this.carrier) {
      const cv = this.carrier.linvel()
      const cw = this.carrier.angvel()
      this.carrierLin = { x: cv.x, y: cv.y, z: cv.z }
      this.carrierAng = { x: cw.x, y: cw.y, z: cw.z }
    }
    const g = world.gravity
    this.gravityStep = { x: g.x * dt, y: g.y * dt, z: g.z * dt }
  }

  /** Call right after the world step. */
  apply(world: World): void {
    const body = this.body
    this.world = world
    this.invInertia = null
    this.severity = 0
    this.crashMass = 0
    this.knockSpeed = 0
    for (let i = 0; i < body.numColliders(); i++) {
      this.collider = body.collider(i)
      world.contactPairsWith(this.collider, this.onPair)
    }
    this.crashEnergy = this.severity > 0 ? (0.5 * this.crashMass * this.severity * this.severity) / body.mass() : 0
    if (this.crumple && this.severity > 0) this.absorb()
    this.world = null
    this.collider = null
  }

  private readonly onPair = (other: Collider): void => {
    // Static world only: props and other vehicles keep the solver's response.
    if (!other.parent()?.isFixed()) return
    this.world!.contactPair(this.collider!, other, this.onManifold)
  }

  private readonly onManifold = (m: TempContactManifold, flipped: boolean): void => {
    const count = m.numSolverContacts()
    if (count === 0) return
    const body = this.body
    if (!this.invInertia) {
      const c = body.worldCom()
      this.com = { x: c.x, y: c.y, z: c.z }
      this.invInertia = body.effectiveWorldInvInertia()
    }
    // Manifold normal points from its first collider to its second: turn it toward this body.
    const raw = m.normal()
    const s = flipped ? 1 : -1
    const n = { x: raw.x * s, y: raw.y * s, z: raw.z * s }
    const v = body.linvel()
    const w = body.angvel()
    const freeLin = { x: this.lin.x + this.gravityStep.x, y: this.lin.y + this.gravityStep.y, z: this.lin.z + this.gravityStep.z }

    // The contact point separating the fastest decides the correction.
    let worst = -Infinity
    let worstR: V3 | null = null
    let worstPoint: Vector | null = null
    for (let k = 0; k < count; k++) {
      const p = m.solverContactPoint(k)
      const r = { x: p.x - this.com.x, y: p.y - this.com.y, z: p.z - this.com.z }
      const vn = dot(pointVelocity(v, w, r), n)
      const free = dot(pointVelocity(freeLin, this.ang, r), n)
      if (-free > this.knockSpeed) this.knockSpeed = -free
      // Crash severity: approach speed the contact had to stop.
      if (-free > CRASH_SPEED && -free - CRASH_SPEED > this.severity) {
        this.severity = -free - CRASH_SPEED
        this.crashMass = effectiveMass(body, this.invInertia, r, n)
      }
      if (vn - Math.max(free, RECOVERY_SPEED) > worst) {
        worst = vn - Math.max(free, RECOVERY_SPEED)
        worstR = r
        worstPoint = p
      }
    }
    if (this.carrier) this.correctCarrier(m, n)
    if (worst <= 0 || !worstR || !worstPoint) return
    const j = worst * effectiveMass(body, this.invInertia, worstR, n)
    body.applyImpulseAtPoint({ x: -n.x * j, y: -n.y * j, z: -n.z * j }, worstPoint, true)
  }

  /** Same inelastic rule for the carrier, at this part's contact points. */
  private correctCarrier(m: TempContactManifold, n: V3): void {
    const carrier = this.carrier!
    const c = carrier.worldCom()
    const v = carrier.linvel()
    const w = carrier.angvel()
    const freeLin = {
      x: this.carrierLin.x + this.gravityStep.x,
      y: this.carrierLin.y + this.gravityStep.y,
      z: this.carrierLin.z + this.gravityStep.z,
    }
    let worst = 0
    let worstR: V3 | null = null
    let worstPoint: Vector | null = null
    for (let k = 0; k < m.numSolverContacts(); k++) {
      const p = m.solverContactPoint(k)
      const r = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z }
      const excess = dot(pointVelocity(v, w, r), n) - Math.max(dot(pointVelocity(freeLin, this.carrierAng, r), n), RECOVERY_SPEED)
      if (excess > worst) {
        worst = excess
        worstR = r
        worstPoint = p
      }
    }
    if (!worstR || !worstPoint) return
    const j = worst * effectiveMass(carrier, carrier.effectiveWorldInvInertia(), worstR, n)
    carrier.applyImpulseAtPoint({ x: -n.x * j, y: -n.y * j, z: -n.z * j }, worstPoint, true)
  }

  /** Spends the crash energy on the body's motion, keeping its direction. */
  private absorb(): void {
    const body = this.body
    const v = body.linvel()
    const w = body.angvel()
    const inertia = body.effectiveAngularInertia()
    const kinetic = 0.5 * body.mass() * dot(v, v) + 0.5 * dot(w, mulSym(inertia, w))
    if (kinetic <= 0) return
    const loss = CRUMPLE * 0.5 * this.crashMass * this.severity * this.severity
    const k = Math.sqrt(Math.max(0, kinetic - loss) / kinetic)
    body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true)
    body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true)
  }
}
