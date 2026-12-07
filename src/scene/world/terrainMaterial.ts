import { Color, MeshLambertMaterial } from 'three'
import { BIOME_DEBUG_COLORS, type BiomeBands } from '@/game/world/terrain'

/** Share of the biome tint over the natural color in gradient mode; lighting still shows relief. */
const GRADIENT_MIX = 0.85

/** Shader values of the biome view modes. */
export const BIOME_VIEW_MODE = { off: 0, gradient: 1, solid: 2 } as const

export interface TerrainOverlayUniforms {
  uBiomeMode: { value: number }
  uBands: { value: [number, number, number, number] }
  uContours: { value: number }
  uContourStep: { value: number }
  uSeasonColor: { value: Color }
  uSeasonMix: { value: number }
}

const VERTEX_HEAD = /* glsl */ `
attribute float biome;
varying float vBiome;
varying float vHeight;
`
const VERTEX_BODY = /* glsl */ `
#include <begin_vertex>
vBiome = biome;
vHeight = position.y;
`

const FRAGMENT_HEAD = /* glsl */ `
uniform float uBiomeMode; // 0 off, 1 gradient, 2 solid
uniform vec4 uBands; // mountainStart, mountainFull, lakeStart, lakeFull
uniform float uContours;
uniform float uContourStep;
uniform vec3 uSeasonColor;
uniform float uSeasonMix;
uniform vec3 uPlainsColor;
uniform vec3 uMountainColor;
uniform vec3 uLakeColor;
varying float vBiome;
varying float vHeight;

// 1 on integer values of v, fading out over widthPx screen pixels.
float isoLine(float v, float widthPx) {
  float d = abs(fract(v + 0.5) - 0.5) / max(fwidth(v), 1e-5);
  return 1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.0, d);
}
`
const FRAGMENT_TINT = /* glsl */ `
#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, uSeasonColor, uSeasonMix);
if (uBiomeMode > 0.5 && uBiomeMode < 1.5) {
  float m = smoothstep(uBands.x, uBands.y, vBiome);
  float l = smoothstep(uBands.z, uBands.w, -vBiome);
  vec3 tint = mix(mix(uPlainsColor, uLakeColor, l), uMountainColor, m);
  diffuseColor.rgb = mix(diffuseColor.rgb, tint, ${GRADIENT_MIX.toFixed(2)});
}
`
const FRAGMENT_OVERLAYS = /* glsl */ `
if (uBiomeMode > 1.5) {
  // Solid: unlit flat color per biome, border where each biome starts.
  gl_FragColor.rgb = vBiome >= uBands.x ? uMountainColor : (-vBiome >= uBands.z ? uLakeColor : uPlainsColor);
}
if (uContours > 0.5) {
  float h = vHeight / uContourStep;
  float line = max(isoLine(h, 1.0) * 0.35, isoLine(h / 5.0, 2.0) * 0.7);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), line);
}
#include <tonemapping_fragment>
`

/**
 * Lambert terrain material with debug overlays computed on the GPU:
 * biome views (gradient or solid) and altitude contour lines.
 * Toggling an overlay only flips a uniform: no geometry rebuild.
 */
export const createTerrainMaterial = (): { material: MeshLambertMaterial; uniforms: TerrainOverlayUniforms } => {
  const uniforms: TerrainOverlayUniforms = {
    uBiomeMode: { value: BIOME_VIEW_MODE.off },
    uBands: { value: [0, 1, 0, 1] },
    uContours: { value: 0 },
    uContourStep: { value: 5 },
    uSeasonColor: { value: new Color() },
    uSeasonMix: { value: 0 },
  }
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uPlainsColor: { value: new Color(BIOME_DEBUG_COLORS.plains) },
      uMountainColor: { value: new Color(BIOME_DEBUG_COLORS.mountains) },
      uLakeColor: { value: new Color(BIOME_DEBUG_COLORS.lakes) },
    })
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_BODY)
    shader.fragmentShader =
      FRAGMENT_HEAD +
      shader.fragmentShader
        .replace('#include <color_fragment>', FRAGMENT_TINT)
        .replace('#include <tonemapping_fragment>', FRAGMENT_OVERLAYS)
  }
  material.customProgramCacheKey = () => 'terrain-overlays'
  return { material, uniforms }
}

/** Ground color of each season, mixed over the natural one. */
export const SEASON_GROUND = {
  spring: { color: '#6fae4a', mix: 0.15 },
  summer: { color: '#000000', mix: 0 },
  autumn: { color: '#a8782f', mix: 0.3 },
  winter: { color: '#e8eef2', mix: 0.65 },
} as const

export const bandsToUniform = (b: BiomeBands): [number, number, number, number] => [
  b.mountainStart,
  b.mountainFull,
  b.lakeStart,
  b.lakeFull,
]
