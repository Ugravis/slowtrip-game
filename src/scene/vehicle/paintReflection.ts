import { Color, type MeshStandardMaterial } from 'three'

/**
 * The drawn vehicles' sky reflection, without an environment map: the reflected direction's height picks a color
 * on a ground, horizon, zenith gradient, worked out in the shader (a few operations a pixel, no texture, no
 * prefiltering). It feeds the specular radiance only: metal and gloss pick it up through their Fresnel, the matte
 * diffuse is left as the lights make it. Rougher surfaces see a flatter average.
 *
 * The colors are uniforms shared by every painted material: the day and night cycle will set them (and the
 * intensity) once a frame, no shader rebuilt.
 */
export const SKY_REFLECTION = {
  skyGround: { value: new Color('#2a2219') },
  skyHorizon: { value: new Color('#dce9f2') },
  skyZenith: { value: new Color('#5d8fc2') },
  skyIntensity: { value: 1 },
}

const PARS = /* glsl */ `
uniform vec3 skyGround;
uniform vec3 skyHorizon;
uniform vec3 skyZenith;
uniform float skyIntensity;
`

/** Right after the lights' maps: `radiance` is the specular light the BRDF then weighs (lights_fragment_end). */
const REFLECT = /* glsl */ `
#include <lights_fragment_maps>
{
  float up = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ).y;
  vec3 sky = up < 0.0
    ? mix( skyHorizon, skyGround, smoothstep( 0.0, 0.12, - up ) )
    : mix( skyHorizon, skyZenith, smoothstep( 0.0, 0.7, up ) );
  vec3 average = ( skyGround + 2.0 * skyHorizon + skyZenith ) * 0.25;
  radiance += mix( sky, average, material.roughness ) * skyIntensity;
}
`

/** Gives a standard material the sky reflection, or takes it off: one shader rebuild either way. */
export const setSkyReflection = (m: MeshStandardMaterial, on: boolean): void => {
  const has = m.userData.skyReflection === true
  if (has === on) return
  m.userData.skyReflection = on
  m.onBeforeCompile = on
    ? (shader) => {
        Object.assign(shader.uniforms, SKY_REFLECTION)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
          .replace('#include <lights_fragment_maps>', REFLECT)
      }
    : () => {}
  m.customProgramCacheKey = on ? () => 'skyReflection' : () => ''
  m.needsUpdate = true
}
