import { useEffect, useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, TorusGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TowPointSpec } from '@/game/winch'
import { KitPart, WithKit, towPointPart } from '@/scene/parts/partsKit'
import { metal } from './materials'

/** Recovery point: a red D-ring in a steel bracket. Tow eye: a steel ring on a short stem, screwed into the bumper. */
const STYLES = {
  recovery: { ring: 0.05, tube: 0.013, color: '#b3261e' },
  eye: { ring: 0.032, tube: 0.008, color: '#c9ccd1' },
} as const
type Style = keyof typeof STYLES
/** Turn about Y from +Z (rear) to each face; front is -Z, left -X. */
const FACING: Record<TowPointSpec['label'], number> = { rear: 0, front: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 }

/**
 * One tow point's geometry in chassis space, its ring centered on the mount and standing out of
 * the body (along the chassis Z at the front or rear, along X on the sides), so a shackle hooks through it.
 * Built pointing to +Z, then turned to face its side.
 */
const towPointGeometry = (style: Style, { label, mount }: TowPointSpec): BufferGeometry => {
  const { ring, tube } = STYLES[style]
  // Ring plane: vertical, along the way it stands out.
  const ringGeo = new TorusGeometry(ring, tube, 6, 14).rotateY(Math.PI / 2)
  const base =
    style === 'recovery'
      ? new BoxGeometry(0.12, 0.13, 0.05).translate(0, 0, -(ring + 0.025))
      : new CylinderGeometry(tube * 1.4, tube * 1.4, 0.07, 6).rotateX(Math.PI / 2).translate(0, 0, -(ring + 0.035))
  const merged = mergeGeometries([ringGeo.toNonIndexed(), base.toNonIndexed()])!.rotateY(FACING[label])
  ringGeo.dispose()
  base.dispose()
  return merged.translate(mount.x, mount.y, mount.z)
}

/** The vehicle's tow points (see `VehicleSpecBase.towPoints`): one mesh each. Road cars get tow eyes. */
export const TowPointView = ({ points, road, kit = false }: { points: readonly TowPointSpec[]; road: boolean; kit?: boolean }) => {
  const style: Style = road ? 'eye' : 'recovery'
  const material = useMemo(() => metal(STYLES[style].color, 0.5), [style])
  const geometries = useMemo(() => points.map((p) => towPointGeometry(style, p)), [points, style])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])
  const drawn = (
    <>
      {geometries.map((g, i) => (
        <mesh key={points[i]!.label} geometry={g} material={material} />
      ))}
    </>
  )
  return (
    <WithKit use={kit} fallback={drawn}>
      {points.map((p) => (
        <KitPart key={p.label} name={towPointPart(road)} position={[p.mount.x, p.mount.y, p.mount.z]} rotation={[0, FACING[p.label], 0]} />
      ))}
    </WithKit>
  )
}
