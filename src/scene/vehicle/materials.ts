import { MeshStandardMaterial, type Material, type Object3D } from 'three'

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

/** A mechanical part seen through everything in front of it (no depth test): hidden until shown (see `showXray`). */
export const xray = (color = '#ffffff'): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0, depthTest: false, depthWrite: false })

/**
 * Shows an x-ray mesh at `level`, 0 to 1: hidden at 0, so it costs no draw call. `primed`: false on the first
 * frame, which draws it unseen instead, so its shader compiles at mount rather than at its first show.
 */
export const showXray = (obj: Object3D, m: Material, level: number, primed: boolean): void => {
  obj.visible = level > 0 || !primed
  m.opacity = XRAY_OPACITY * level
}
