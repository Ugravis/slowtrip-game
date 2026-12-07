import type { MeshStandardMaterial } from 'three'
import { patchSkyReflection } from './paintReflection'

/**
 * Glass fades out within reach of the eye (meters from the camera): a head leaning through a window never sees the
 * pane cut by the near plane, nor a tinted sheet glued to the lens. Past `FADE_END` the glass is as painted; the cab's
 * panes sit farther than that from the seated eye.
 */
const FADE_START = 0.08
const FADE_END = 0.22

/** `vViewPosition` is the fragment's position from the camera; the alpha is scaled right before it is written. */
const FADE = /* glsl */ `
diffuseColor.a *= smoothstep( ${FADE_START.toFixed(2)}, ${FADE_END.toFixed(2)}, length( vViewPosition ) );
#include <opaque_fragment>
`

/** The vehicle glass's shader: the near-eye fade, and the sky reflection when `sky`. Rebuilt only when `sky` flips. */
export const setGlassShader = (m: MeshStandardMaterial, sky: boolean): void => {
  const key = sky ? 'glass+sky' : 'glass'
  if (m.userData.glassShader === key) return
  m.userData.glassShader = key
  m.onBeforeCompile = (shader) => {
    if (sky) patchSkyReflection(shader)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', FADE)
  }
  m.customProgramCacheKey = () => key
  m.needsUpdate = true
}
