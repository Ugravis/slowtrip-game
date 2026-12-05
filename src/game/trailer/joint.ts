import type RAPIER from '@dimforge/rapier3d-compat'
import type { ImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-compat'
import type { Vec3 } from '@/game/core/math'
import { isFifthWheel, type CouplerKind } from './hitch'

export type JointApi = Pick<typeof RAPIER, 'JointData' | 'JointAxesMask'>

/**
 * Joins a trailer to its towing vehicle at the coupling point (`hitch` and `coupler` in each
 * chassis' space, at the same world point). A ball or a drawbar eye on a hook: a ball joint, free in
 * every rotation. A kingpin in a fifth wheel: free to turn about it and to pitch, the saddle holding
 * the roll, so part of the trailer's weight and its sway rest on the tractor. The two bodies collide:
 * their volumes clear each other up to a jackknife (first touch past 78° of articulation for drawbars,
 * about 130° for semitrailers), and a trailer rolling over lands on its tractor instead of through it.
 */
export const createCouplingJoint = (
  world: World,
  rapier: JointApi,
  tractor: RigidBody,
  hitch: Vec3,
  trailer: RigidBody,
  coupler: Vec3,
  kind: CouplerKind,
): ImpulseJoint => {
  const { JointData, JointAxesMask } = rapier
  const data = isFifthWheel(kind)
    ? // Joint X axis along the chassis: the roll is locked, yaw and pitch stay free.
      JointData.generic(hitch, coupler, { x: 0, y: 0, z: 1 }, JointAxesMask.LinX | JointAxesMask.LinY | JointAxesMask.LinZ | JointAxesMask.AngX)
    : JointData.spherical(hitch, coupler)
  const joint = world.createImpulseJoint(data, tractor, trailer, true)
  joint.setContactsEnabled(true)
  return joint
}
