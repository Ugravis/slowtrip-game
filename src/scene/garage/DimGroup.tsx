import { useThree } from '@react-three/fiber'
import { useEffect, useRef, type ReactNode } from 'react'
import type { Group, Material, Object3D } from 'three'

/** Share of its opacity a dimmed material keeps. */
export const DIM_OPACITY = 0.1

interface Swapped {
  object: Object3D & { material: Material | Material[] }
  material: Material | Material[]
}

const hasMaterial = (o: Object3D): o is Swapped['object'] => 'material' in o && (o as { material?: unknown }).material !== undefined

/**
 * Draws what it holds faint while `dim` is set: once, on the change, each material it uses is swapped
 * for a see-through twin (shared materials: one twin each), and put back after. Never per frame.
 * `again` re-runs the swap when something mounted inside since (lights, a rebuilt part).
 */
export const DimGroup = ({ dim, again, children }: { dim: boolean; again?: unknown; children: ReactNode }) => {
  const group = useRef<Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const root = group.current
    if (!root || !dim) return
    const twins = new Map<Material, Material>()
    const twin = (m: Material): Material => {
      let t = twins.get(m)
      if (!t) {
        t = m.clone()
        t.transparent = true
        t.opacity = m.opacity * DIM_OPACITY
        t.depthWrite = false
        twins.set(m, t)
      }
      return t
    }
    const swapped: Swapped[] = []
    root.traverse((o) => {
      if (!hasMaterial(o)) return
      swapped.push({ object: o, material: o.material })
      o.material = Array.isArray(o.material) ? o.material.map(twin) : twin(o.material)
    })
    invalidate()
    return () => {
      for (const s of swapped) s.object.material = s.material
      for (const t of twins.values()) t.dispose()
      invalidate()
    }
  }, [dim, again, invalidate])
  return <group ref={group}>{children}</group>
}
