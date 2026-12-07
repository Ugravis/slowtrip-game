import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { DataTexture, DoubleSide, MeshStandardMaterial, NearestFilter, RGBAFormat, SRGBColorSpace } from 'three'
import { PALETTE_CELLS, createPaletteTexels, interiorGlassOpacity, paintSpecOf, writePaletteTexels, type GlassTint, type Motif, type PaintScheme, type VehiclePaint as Paint } from '@/game/garage'
import { modelOf, tierOf, type VehicleUnitId } from '@/game/vehicle'
import { useFitStore } from '@/state/fitStore'
import { useDebugStore } from '@/state/debugStore'
import { usePlayerStore } from '@/state/playerStore'
import { useVehicleStore } from '@/state/vehicleStore'
import { setGlassShader } from './glassShader'
import { setSkyReflection } from './paintReflection'

/** A drawn vehicle's own materials, painted from its fit: the palette (body model, rims, kit parts) and the glass. */
export interface PaintMaterials {
  palette: MeshStandardMaterial
  glass: MeshStandardMaterial
}

const PaintContext = createContext<PaintMaterials | null>(null)

/** Hands given materials to the parts inside, as a drawn vehicle does (the dev pages paint with their own). */
export const ProvidePaint = ({ materials, children }: { materials: PaintMaterials | null; children: ReactNode }) => (
  <PaintContext.Provider value={materials}>{children}</PaintContext.Provider>
)

/** The enclosing vehicle's paint materials; null outside a drawn vehicle (the models keep their own). */
export const usePaintMaterials = (): PaintMaterials | null => useContext(PaintContext)

/** One texel per palette cell, read as is: no filtering between cells, no mipmaps. */
const cellTexture = (data: Uint8Array, srgb: boolean): DataTexture => {
  const t = new DataTexture(data, PALETTE_CELLS, 1, RGBAFormat)
  t.magFilter = NearestFilter
  t.minFilter = NearestFilter
  t.generateMipmaps = false
  if (srgb) t.colorSpace = SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** What a look paints: the pieces' colors and finishes, the motifs on, the glass tint. */
export interface PaintLook {
  paint: Paint
  motifs: readonly Motif[]
  glass: GlassTint
}

/**
 * Materials painted with a look, or null when `enabled` is false. Their two tiny textures are rewritten when the
 * look changes: one draw call and one shader as before, never a new material. `fromCab`: the glass is seen from the
 * driver's seat, lighter and without the sky's reflection (see `interiorGlassOpacity`).
 */
export const usePaintLook = (enabled: boolean, { paint, motifs, glass }: PaintLook, scheme: PaintScheme, fromCab = false): PaintMaterials | null => {
  const sky = useDebugStore((s) => s.skyReflection)

  const own = useMemo(() => {
    if (!enabled) return null
    const texels = createPaletteTexels()
    const color = cellTexture(texels.color, true)
    const surface = cellTexture(texels.surface, false)
    // The maps carry the values: roughness and metalness factors of 1 leave them as they are. One-sided, as the
    // models are built (Blender's backface culling): back to back faces never z-fight, half the faces aren't shaded.
    const palette = new MeshStandardMaterial({ map: color, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1 })
    // Blended without writing depth, so what is behind it still shows.
    const glassMaterial = new MeshStandardMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.1, metalness: 0 })
    return { texels, color, surface, materials: { palette, glass: glassMaterial } }
  }, [enabled])

  // Painted during render, before the frame that draws it.
  if (own) {
    writePaletteTexels(paint, motifs, scheme, own.texels)
    own.color.needsUpdate = true
    own.surface.needsUpdate = true
    own.materials.glass.color.set(glass.color)
    own.materials.glass.opacity = fromCab ? interiorGlassOpacity(glass.opacity) : glass.opacity
    // Gloss and metal read by what they reflect: the sky, worked out in the shader (see `paintReflection`).
    setSkyReflection(own.materials.palette, sky)
    setGlassShader(own.materials.glass, sky && !fromCab)
  }

  useEffect(
    () => () => {
      if (!own) return
      own.color.dispose()
      own.surface.dispose()
      own.materials.palette.dispose()
      own.materials.glass.dispose()
    },
    [own],
  )

  return own?.materials ?? null
}

/**
 * Gives a drawn (prod) vehicle's parts its own materials, painted from its fit: the body model and the kit share
 * the palette's layout, so one material paints both. A dev vehicle keeps its reading colors (no materials).
 */
export const VehiclePaint = ({ id, children }: { id: VehicleUnitId; children: ReactNode }) => {
  const paint = useFitStore((s) => s.vehicles[id].paint)
  const motifs = useFitStore((s) => s.vehicles[id].motifs)
  const glass = useFitStore((s) => s.vehicles[id].glass)
  // Driven from the cockpit view: the player looks out through this vehicle's glass.
  const cockpit = usePlayerStore((s) => s.mode === 'driving' && s.vehicleView === 'cockpit')
  const playerCamera = useDebugStore((s) => s.cameraMode === 'player')
  const active = useVehicleStore((s) => s.active === id)
  const fromCab = cockpit && playerCamera && active
  const materials = usePaintLook(tierOf(modelOf(id)) === 'prod', { paint, motifs, glass }, paintSpecOf(modelOf(id)).scheme, fromCab)
  return <PaintContext.Provider value={materials}>{children}</PaintContext.Provider>
}
