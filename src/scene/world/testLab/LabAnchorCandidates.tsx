import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type InstancedMesh } from 'three'
import type { AnchorCandidate, AnchorCandidateStatus } from '@/game/world/testLab'

/** Debug colors: kept anchors, props dropped for a bigger one nearby, props too small to hold. */
const COLORS: Record<AnchorCandidateStatus, string> = { kept: '#3ddc5a', cluster: '#ff8a1f', small: '#ff3355' }
/** Marker radius, in meters; a little see-through, like the winch picker dots. */
const SIZE = 0.22

/**
 * Debug view of every prop considered as a winch anchor, colored by verdict (see `COLORS`).
 * One instanced mesh, seen through everything, static: drawn only while the debug flag is on.
 */
export const LabAnchorCandidates = ({ candidates }: { candidates: AnchorCandidate[] }) => {
  const mesh = useRef<InstancedMesh>(null)
  const res = useMemo(
    () => ({
      geo: new SphereGeometry(SIZE, 10, 8),
      mat: new MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.75, toneMapped: false }),
    }),
    [],
  )
  useEffect(
    () => () => {
      res.geo.dispose()
      res.mat.dispose()
    },
    [res],
  )

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const matrix = new Matrix4()
    const q = new Quaternion()
    const p = new Vector3()
    const one = new Vector3(1, 1, 1)
    const color = new Color()
    candidates.forEach((c, i) => {
      const a = c.anchor.position
      m.setMatrixAt(i, matrix.compose(p.set(a.x, a.y, a.z), q, one))
      m.setColorAt(i, color.set(COLORS[c.status]))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [candidates])

  if (candidates.length === 0) return null
  return <instancedMesh ref={mesh} args={[res.geo, res.mat, candidates.length]} renderOrder={12} />
}
