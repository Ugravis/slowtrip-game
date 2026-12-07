import { Color, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three'

/**
 * The drawn vehicles' sky reflection, without an environment map: the reflected direction's height picks a color
 * on a ground, horizon, zenith gradient, worked out in the shader (a few operations a pixel, no texture, no
 * prefiltering). It feeds the specular radiance only: metal and gloss pick it up through their Fresnel, the matte
 * diffuse is left as the lights make it. Rougher surfaces see a flatter average.
 *
 * The colors are uniforms shared by every painted material: the day and night cycle sets them once a frame
 * (Lighting), no shader rebuilt.
 */
export const DAY_REFLECTION = { ground: new Color('#2a2219'), horizon: new Color('#dce9f2'), zenith: new Color('#5d8fc2') }

export const SKY_REFLECTION = {
  skyGround: { value: DAY_REFLECTION.ground.clone() },
  skyHorizon: { value: DAY_REFLECTION.horizon.clone() },
  skyZenith: { value: DAY_REFLECTION.zenith.clone() },
  skyIntensity: { value: 1 },
}

/** Back to the daylight reflection, for the scenes without a clock (garage showroom). */
export const resetSkyReflection = (): void => {
  SKY_REFLECTION.skyGround.value.copy(DAY_REFLECTION.ground)
  SKY_REFLECTION.skyHorizon.value.copy(DAY_REFLECTION.horizon)
  SKY_REFLECTION.skyZenith.value.copy(DAY_REFLECTION.zenith)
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

/** Adds the sky reflection to a standard material's shader, for materials that patch it further (see `glassShader`). */
export const patchSkyReflection = (shader: WebGLProgramParametersWithUniforms): void => {
  Object.assign(shader.uniforms, SKY_REFLECTION)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
    .replace('#include <lights_fragment_maps>', REFLECT)
}

/** Gives a standard material the sky reflection, or takes it off: one shader rebuild either way. */
export const setSkyReflection = (m: MeshStandardMaterial, on: boolean): void => {
  const has = m.userData.skyReflection === true
  if (has === on) return
  m.userData.skyReflection = on
  m.onBeforeCompile = on ? patchSkyReflection : () => {}
  m.customProgramCacheKey = on ? () => 'skyReflection' : () => ''
  m.needsUpdate = true
}
