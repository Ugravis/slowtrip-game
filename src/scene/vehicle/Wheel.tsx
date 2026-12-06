import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial, Vector2, type BufferGeometry, type Group, type Material } from 'three'
import { loadColor, type WheelState } from '@/game/vehicle'

export interface WheelHandles {
  /** Positioned at the hub; rotated around Y for steering. */
  pivot: Group | null
  /** Spins around the axle (X). */
  spin: Group | null
  tire: MeshStandardMaterial
  /** Tire deformation uniforms, read by the tire material's vertex shader. */
  squash: { value: number }
  /** Ground direction in the spinning tire's YZ plane (it turns with the spin). */
  down: { value: Vector2 }
  /** A drawn (prod) tire keeps its model color: no load shown. */
  plain?: boolean
}

interface Props {
  tire: BufferGeometry
  rim: BufferGeometry
  rimMaterial: Material
  handles: WheelHandles
  /** Turned outside in across the axle: a model wheel's outer face, on the left side. */
  mirror?: boolean
}

/** One wheel: the tire's color shows its load (see `loadColor`), its shape the squash (see `createTireMaterial`). */
export const Wheel = ({ tire, rim, rimMaterial, handles, mirror = false }: Props) => {
  useEffect(() => () => handles.tire.dispose(), [handles])
  return (
    <group ref={(g) => void (handles.pivot = g)}>
      <group ref={(g) => void (handles.spin = g)} scale-x={mirror ? -1 : 1}>
        <mesh geometry={tire} material={handles.tire} />
        <mesh geometry={rim} material={rimMaterial} />
      </group>
    </group>
  )
}

/** Sidewall bulge per meter of squash, relative to the tire half width. */
const BULGE_PER_SQUASH = 1.2

/**
 * Squashes the tire on the GPU: vertices past the ground plane (radius − squash, toward `down`)
 * are flattened onto it, and the sidewalls bulge out near the contact. Same program for every tire.
 */
const createTireMaterial = (radius: number, width: number, squash: { value: number }, down: { value: Vector2 }) => {
  const material = new MeshStandardMaterial({ roughness: 0.95 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTireRadius = { value: radius }
    shader.uniforms.uBulge = { value: BULGE_PER_SQUASH / (width / 2) }
    shader.uniforms.uSquash = squash
    shader.uniforms.uDown = down
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTireRadius;\nuniform float uBulge;\nuniform float uSquash;\nuniform vec2 uDown;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float toGround = dot(transformed.yz, uDown);
        transformed.yz -= uDown * max(0.0, toGround - (uTireRadius - uSquash));
        float lower = clamp((toGround - 0.3 * uTireRadius) / (0.7 * uTireRadius), 0.0, 1.0);
        transformed.x *= 1.0 + uBulge * uSquash * lower * lower;`,
      )
  }
  material.customProgramCacheKey = () => 'tire-squash'
  return material
}

export const useWheelHandles = (count: number, radius: number, width: number): WheelHandles[] =>
  useMemo(
    () =>
      Array.from({ length: count }, () => {
        const squash = { value: 0 }
        const down = { value: new Vector2(-1, 0) }
        return { pivot: null, spin: null, squash, down, tire: createTireMaterial(radius, width, squash, down) }
      }),
    [count, radius, width],
  )

/** Darkened load color: still reads as rubber, but the load shows at a glance. */
export const TIRE_SHADE = 0.55

export const updateWheel = (h: WheelHandles, s: WheelState, staticLoad: number): void => {
  if (!h.pivot || !h.spin) return
  h.pivot.rotation.y = -s.steer
  h.spin.rotation.x = s.rotation
  // World down seen from the spinning tire: the flat spot stays under the hub as the wheel turns.
  h.down.value.set(-Math.cos(s.rotation), Math.sin(s.rotation))
  h.squash.value = s.deflection
  if (h.plain) return
  const [r, g, b] = loadColor(s.load / staticLoad, s.inContact)
  h.tire.color.setRGB(r * TIRE_SHADE, g * TIRE_SHADE, b * TIRE_SHADE)
}
