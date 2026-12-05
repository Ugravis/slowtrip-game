import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, Color, CylinderGeometry, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { buildTrackDriveLayout, type TrackDriveLayer, type TrackDrivePart, type TrackedSpec } from '@/game/vehicle'
import { placeBetween } from './suspensionLayout'

/** Per layer: steel for the gears and the pumps, black rubber for the hoses. */
const COLOR: Record<TrackDriveLayer, string> = {
  hydraulic: '#4f5a64',
  gearbox: '#56606a',
  propshaft: '#8a939c',
  differential: '#4b5560',
  halfShaft: '#8a939c',
}
const HOSE = '#1d1f21'

/**
 * A tracked vehicle's drive components (see `buildTrackDriveLayout`), fixed to the chassis: placed once,
 * three draw calls (boxes, drums, shafts and hoses).
 */
export const TrackDriveParts = ({ spec }: { spec: TrackedSpec }) => {
  const parts = useMemo(() => buildTrackDriveLayout(spec), [spec])
  const counts = useMemo(() => {
    const c = { box: 0, cylinder: 0, rod: 0 }
    for (const p of parts) c[p.shape]++
    return c
  }, [parts])
  const assets = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      drum: new CylinderGeometry(1, 1, 1, 14),
      rod: new CylinderGeometry(1, 1, 1, 8),
      mat: new MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 }),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const a of Object.values(assets)) a.dispose()
    },
    [assets],
  )
  const boxes = useRef<InstancedMesh>(null)
  const drums = useRef<InstancedMesh>(null)
  const rods = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const meshes = { box: boxes.current, cylinder: drums.current, rod: rods.current }
    if (!meshes.box || !meshes.cylinder || !meshes.rod) return
    const dummy = new Object3D()
    const a = new Vector3()
    const b = new Vector3()
    const color = new Color()
    const next = { box: 0, cylinder: 0, rod: 0 }
    const place = (p: TrackDrivePart): void => {
      dummy.position.set(0, 0, 0)
      dummy.rotation.set(0, 0, 0)
      dummy.quaternion.identity()
      if (p.shape === 'box') {
        dummy.position.set(p.center.x, p.center.y, p.center.z)
        dummy.scale.set(p.size.x, p.size.y, p.size.z)
      } else if (p.shape === 'cylinder') {
        dummy.position.set(p.center.x, p.center.y, p.center.z)
        dummy.rotation.set(p.axis === 'z' ? Math.PI / 2 : 0, 0, p.axis === 'x' ? Math.PI / 2 : 0)
        dummy.scale.set(p.radius, p.length, p.radius)
      } else {
        a.set(p.from.x, p.from.y, p.from.z)
        b.set(p.to.x, p.to.y, p.to.z)
        placeBetween(a, b, p.radius, dummy)
      }
      dummy.updateMatrix()
      const mesh = meshes[p.shape]!
      const i = next[p.shape]++
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, color.set(p.shape === 'rod' && p.layer === 'hydraulic' ? HOSE : COLOR[p.layer]))
    }
    for (const p of parts) place(p)
    for (const mesh of Object.values(meshes)) {
      mesh!.instanceMatrix.needsUpdate = true
      if (mesh!.instanceColor) mesh!.instanceColor.needsUpdate = true
    }
  }, [parts])

  return (
    <>
      <instancedMesh ref={boxes} args={[assets.box, assets.mat, Math.max(1, counts.box)]} count={counts.box} frustumCulled={false} />
      <instancedMesh ref={drums} args={[assets.drum, assets.mat, Math.max(1, counts.cylinder)]} count={counts.cylinder} frustumCulled={false} />
      <instancedMesh ref={rods} args={[assets.rod, assets.mat, Math.max(1, counts.rod)]} count={counts.rod} frustumCulled={false} />
    </>
  )
}
