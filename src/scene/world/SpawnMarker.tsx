import { useEffect, useMemo } from 'react'
import { DoubleSide, PlaneGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec3 } from '@/game/core/math'
import type { SpawnLayout } from '@/game/vehicle'

const ZONE_LINE = 0.2
const SLOT_LINE = 0.1
/** Lifts the paint off the ground to avoid z-fighting. */
const GROUND_OFFSET = 0.05

/**
 * A flat painted strip from (ax, az) to (bx, bz), axis-aligned, in the XZ plane. Strips along X
 * cover the corners, strips along Z stop short of them: no overlap blending twice.
 */
const strip = (ax: number, az: number, bx: number, bz: number, width: number): BufferGeometry => {
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az)
  const length = alongX ? Math.abs(bx - ax) + width : Math.abs(bz - az) - width
  return new PlaneGeometry(alongX ? length : width, alongX ? width : length)
    .rotateX(-Math.PI / 2)
    .translate((ax + bx) / 2, 0, (az + bz) / 2)
}

const merge = (parts: BufferGeometry[]): BufferGeometry => {
  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Incompatible geometries')
  return merged
}

/** Rectangle outline as four strips. */
const outline = (x0: number, z0: number, x1: number, z1: number, width: number): BufferGeometry[] => [
  strip(x0, z0, x1, z0, width),
  strip(x0, z1, x1, z1, width),
  strip(x0, z0, x0, z1, width),
  strip(x1, z0, x1, z1, width),
]

/** Ground paint of the spawn: the zone's outline, one parking slot per vehicle and one per trailer. */
export const SpawnMarker = ({ center, layout }: { center: Vec3; layout: SpawnLayout }) => {
  const geometry = useMemo(() => {
    const { zone, slots, slotWidth, slotLength } = layout
    const zoneParts = outline(
      zone.center.x - zone.halfWidth,
      zone.center.z - zone.halfLength,
      zone.center.x + zone.halfWidth,
      zone.center.z + zone.halfLength,
      ZONE_LINE,
    )
    // Slot grid, row by row (wheeled, then tracked): shared front and back lines, one divider per edge (no
    // doubled, brighter strips).
    const slotParts: BufferGeometry[] = []
    for (const z of new Set(slots.map((s) => s.center.z))) {
      const row = slots.filter((s) => s.center.z === z)
      const left = row[0]!.center.x - slotWidth / 2
      const right = row[row.length - 1]!.center.x + slotWidth / 2
      const front = z - slotLength / 2
      const back = z + slotLength / 2
      slotParts.push(strip(left, front, right, front, SLOT_LINE), strip(left, back, right, back, SLOT_LINE))
      for (let i = 0; i <= row.length; i++) {
        const x = left + i * slotWidth
        slotParts.push(strip(x, front, x, back, SLOT_LINE))
      }
    }
    // Trailer slots, one outline each: they stand apart, behind the vehicles that tow them.
    for (const t of layout.trailerSlots) {
      slotParts.push(
        ...outline(
          t.center.x - slotWidth / 2,
          t.center.z - layout.trailerSlotLength / 2,
          t.center.x + slotWidth / 2,
          t.center.z + layout.trailerSlotLength / 2,
          SLOT_LINE,
        ),
      )
    }
    return { zone: merge(zoneParts), slots: merge(slotParts) }
  }, [layout])
  useEffect(
    () => () => {
      geometry.zone.dispose()
      geometry.slots.dispose()
    },
    [geometry],
  )

  return (
    <group position={[center.x, center.y + GROUND_OFFSET, center.z]}>
      <mesh geometry={geometry.zone}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.8} side={DoubleSide} depthWrite={false} />
      </mesh>
      <mesh geometry={geometry.slots}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.5} side={DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
}
