import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Mesh, NearestFilter, Vector3, type Material, type MeshStandardMaterial } from 'three'
import type { DoorSet, FuelFlap } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { WHEEL_PARTS } from './bodyModels'
import type { LampLenses } from './Headlights'
import { usePaintMaterials } from './VehiclePaint'

/** Longest frame step the doors take: a stall never flings them. */
const MAX_DOOR_DT = 0.1
/** Dev panel's see-through body (`bodyModel: 'ghost'`): just enough to read the shape over the kit parts. */
const GHOST_OPACITY = 0.2

/**
 * The palette is read cell by cell, never mipmapped: a smaller level would blend neighboring colors. Glass
 * blends without writing depth, so what is behind it still shows.
 */
export const prepareModelMaterial = (m: Material): void => {
  if (m.transparent) m.depthWrite = false
  const map = (m as MeshStandardMaterial).map
  if (map && map.minFilter !== NearestFilter) {
    map.minFilter = NearestFilter
    map.generateMipmaps = false
    map.needsUpdate = true
  }
}

/**
 * Model parts the game drives itself, the lamp lenses (`lamp_*`) and the parts it moves (`flap_<id>`): technical
 * parts, kept solid in the dev panel's ghost and hidden views.
 */
const isTechnical = (name: string): boolean => name.startsWith('flap_') || name.startsWith('lamp_')

/** The fuel flap's swing and what drives it: the tank's liters pumped in so far. */
export interface ModelFuelFlap {
  flap: FuelFlap
  refueled: () => number
}

/**
 * A vehicle's drawn body: one palette-textured mesh, the glass, and the doors as their own nodes
 * (`door_<id>`, origin on the hinge), swung by `doors`. The lamp lenses (`lamp_head`, `lamp_tail`, any shape)
 * take the `lenses` materials, so they light up; the fuel flap (`flap_fuel`, origin on the hinge) swings with
 * `fuelFlap`. The wheel parts stay out: the rig draws them.
 */
export const BodyModel = ({ url, doors, lenses, fuelFlap }: { url: string; doors?: DoorSet; lenses?: LampLenses; fuelFlap?: ModelFuelFlap }) => {
  const { scene } = useGLTF(url)
  const paint = usePaintMaterials()
  const { model, hinges, flap } = useMemo(() => {
    // The vehicle's own paint where it has one: the glass (the blended material) and the palette.
    const painted = (m: Material): Material => {
      if (paint) return m.transparent ? paint.glass : paint.palette
      prepareModelMaterial(m)
      return m
    }
    const root = scene.clone(true)
    for (const name of WHEEL_PARTS) root.getObjectByName(name)?.removeFromParent()
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      if (lenses && o.name === 'lamp_head') o.material = lenses.head
      else if (lenses && o.name === 'lamp_tail') o.material = lenses.tail
      // An array only where there was one: a single-material mesh has no groups to draw an array with.
      else o.material = Array.isArray(o.material) ? o.material.map(painted) : painted(o.material as Material)
    })
    const hinges = (doors?.doors ?? []).map((d) => ({
      node: root.getObjectByName(`door_${d.id}`) ?? null,
      axis: new Vector3(d.axis.x, d.axis.y, d.axis.z),
    }))
    const a = fuelFlap?.flap.spec.axis
    const flap = { node: root.getObjectByName('flap_fuel') ?? null, axis: a ? new Vector3(a.x, a.y, a.z) : new Vector3(0, 1, 0) }
    return { model: root, hinges, flap }
  }, [scene, doors, lenses, fuelFlap, paint])
  const view = useDebugStore((s) => s.bodyModel)

  // Dev panel: see-through on its own material copies (the loaded ones are shared), or hidden; technical parts stay.
  useEffect(() => {
    const swapped: { mesh: Mesh; material: Mesh['material'] }[] = []
    const copies: Material[] = []
    model.traverse((o) => {
      if (!(o instanceof Mesh) || isTechnical(o.name)) return
      o.visible = view !== 'hidden'
      if (view !== 'ghost') return
      swapped.push({ mesh: o, material: o.material })
      const ghostOf = (m: Material): Material => {
        const c = m.clone()
        c.transparent = true
        c.opacity = Math.min(c.opacity, GHOST_OPACITY)
        c.depthWrite = false
        copies.push(c)
        return c
      }
      // An array only where there was one: a single-material mesh has no groups to draw an array with.
      o.material = Array.isArray(o.material) ? o.material.map(ghostOf) : ghostOf(o.material)
    })
    return () => {
      for (const { mesh, material } of swapped) mesh.material = material
      for (const c of copies) c.dispose()
    }
  }, [model, view])

  useFrame((_, delta) => {
    const dt = Math.min(delta, MAX_DOOR_DT)
    if (doors) {
      doors.step(dt)
      hinges.forEach((h, i) => h.node?.quaternion.setFromAxisAngle(h.axis, doors.angle(i)))
    }
    if (fuelFlap && flap.node) {
      fuelFlap.flap.step(dt, fuelFlap.refueled())
      flap.node.quaternion.setFromAxisAngle(flap.axis, fuelFlap.flap.angle())
    }
  })

  return <primitive object={model} />
}
