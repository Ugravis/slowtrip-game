import { MeshStandardMaterial } from 'three'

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
