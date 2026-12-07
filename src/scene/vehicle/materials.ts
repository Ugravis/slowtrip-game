import { MeshStandardMaterial, NotEqualStencilFunc, ReplaceStencilOp, type Material, type Object3D } from 'three'

/**
 * Visual convention: opaque parts are used by the simulation (anchors, springs,
 * hubs, axles, wheels); see-through parts only help reading it (frame, arms, links).
 */
export const metal = (color: string, roughness = 0.5): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness, metalness: 0.3 })

export const ghost = (color = '#7f95a8'): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.28, depthWrite: false })

export const SPRING_COLOR = '#d23c2c'
export const ANCHOR_COLOR = '#f2f2f2'

/** Width of the compartment edges (engine, load bay), in pixels: thicker than the body's own. */
export const BOX_EDGE_WIDTH = 1.5

/** X-ray opacity at full show (see `XrayPulse`). */
export const XRAY_OPACITY = 0.6
/**
 * X-rays draw after the see-through reading aids (1), before the head-up display (2): seen through the body
 * and the dashboard, under the display and the driver's hands.
 */
export const XRAY_RENDER_ORDER = 1.5

/** A tank's shell, and the drive parts, seen through the body: their color, and this share of `XRAY_OPACITY`. */
export const XRAY_SHELL_COLOR = '#c8d2da'
export const XRAY_SHELL = 0.4

/**
 * A mechanical part seen through everything in front of it (no depth test): hidden until shown (see `showXray`).
 * `union`: a stencil value shared by parts drawn as one shape (an engine block and its sump): each pixel is
 * drawn once whatever the overlaps, so the shape reads as its outline, without darker seams. Free: no extra pass.
 */
export const xray = (color = '#ffffff', union?: number): MeshStandardMaterial => {
  const m = new MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
  if (union !== undefined) {
    m.stencilWrite = true
    m.stencilRef = union
    m.stencilFunc = NotEqualStencilFunc
    m.stencilZPass = ReplaceStencilOp
  }
  return m
}

/** Stencil values of the parts drawn as one shape (see `xray`): the engine, the drive parts. */
export const XRAY_ENGINE = 1
export const XRAY_DRIVE = 2

/**
 * Shows an x-ray mesh at `level`, 0 to 1: hidden at 0, so it costs no draw call. `primed`: false on the first
 * frame, which draws it unseen instead, so its shader compiles at mount rather than at its first show.
 */
export const showXray = (obj: Object3D, m: Material, level: number, primed: boolean, opacity = XRAY_OPACITY): void => {
  obj.visible = level > 0 || !primed
  m.opacity = opacity * level
}
