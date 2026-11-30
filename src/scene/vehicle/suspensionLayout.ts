import { Vector3, type Quaternion } from 'three'

const UP = new Vector3(0, 1, 0)
const dir = new Vector3()

/** Writes into position/quaternion/scale so a unit Y-cylinder (or coil) spans a → b with the given radius. */
export const placeBetween = (
  a: Vector3,
  b: Vector3,
  radius: number,
  out: { position: Vector3; quaternion: Quaternion; scale: Vector3 },
): void => {
  dir.subVectors(b, a)
  const len = dir.length()
  out.position.addVectors(a, b).multiplyScalar(0.5)
  if (len > 1e-6) out.quaternion.setFromUnitVectors(UP, dir.divideScalar(len))
  out.scale.set(radius, len, radius)
}
