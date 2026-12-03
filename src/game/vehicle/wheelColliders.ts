import type { Collider, ColliderDesc, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Quat, Vec3 } from '@/game/core/math'
import { WHEEL_COLLIDER_GROUPS } from '@/game/physics/groups'

/** The Rapier class this module instantiates, injected so it never initializes the WASM itself. */
export interface WheelColliderApi {
  ColliderDesc: typeof ColliderDesc
}

/**
 * Smaller than the tire by this much, in meters (at most 40 % of it): a squashed tire never touches
 * a deck with it, while a body met side-on still stops it.
 */
const MARGIN = 0.12
/** sin 45° = cos 45°: a quarter turn's quaternion components. */
const K = Math.SQRT1_2

/**
 * One solid cylinder per wheel, on the chassis at its hub: the wheels hit other vehicles, trailers
 * and props (not the static world: the suspension sweeps own that, see `WHEEL_COLLIDER_GROUPS`).
 * Massless; placed every simulated step, where the suspension put the hub.
 */
export class WheelColliders {
  private readonly colliders: Collider[]
  private readonly rotation: Quat = { x: 0, y: 0, z: 0, w: 1 }

  constructor(
    private readonly world: World,
    rapier: WheelColliderApi,
    chassis: RigidBody,
    count: number,
    radius: number,
    width: number,
  ) {
    const r = Math.max(radius * 0.6, radius - MARGIN)
    const desc = () =>
      rapier.ColliderDesc.cylinder(width * 0.45, r).setDensity(0).setFriction(0.3).setRestitution(0).setCollisionGroups(WHEEL_COLLIDER_GROUPS)
    this.colliders = Array.from({ length: count }, () => world.createCollider(desc(), chassis))
  }

  /** Puts wheel `i` at `hub` (chassis space), steered `steer` (positive turns right). */
  place(i: number, hub: Vec3, steer: number): void {
    const c = this.colliders[i]
    if (!c) return
    c.setTranslationWrtParent(hub)
    // The cylinder's axis (+Y) laid along the axle (+X): a quarter turn about -Z; then the steering,
    // about +Y (positive steer turns the wheel right, toward -Y rotation). yaw(-steer) · rotZ(-90°).
    const h = -steer / 2
    const sy = Math.sin(h)
    const cy = Math.cos(h)
    const q = this.rotation
    q.x = -sy * K
    q.y = sy * K
    q.z = -cy * K
    q.w = cy * K
    c.setRotationWrtParent(q)
  }

  dispose(): void {
    for (const c of this.colliders) if (this.world.getCollider(c.handle)) this.world.removeCollider(c, false)
    this.colliders.length = 0
  }
}
