import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Vec3 } from '@/game/core/math'
import { TRAILERS } from '@/game/trailer'
import { VEHICLES, bodyBounds, type SpawnLayout } from '@/game/vehicle'
import { translate, useLangStore, vehicleName } from '@/i18n'

/** Sign height in the world, in meters. */
const SIGN_HEIGHT = 0.25
/** Canvas height: sharp at parking distance, small enough for mobile. */
const CANVAS_PX = 64
const FONT_PX = 36
const PADDING_PX = 22
/** Gap between the tallest roof of the fleet and the signs, in meters. */
const ROOF_GAP = 1

/** One height for every sign, above the tallest vehicle: chassis origin sits about a wheel radius off the ground. */
const signY = (layout: SpawnLayout): number =>
  Math.max(
    ...layout.slots.map(({ id }) => bodyBounds(VEHICLES[id].spec).max.y + VEHICLES[id].spec.wheelRadius),
    ...layout.trailerSlots.map(({ id }) => bodyBounds(TRAILERS[id].spec).max.y + TRAILERS[id].spec.wheelRadius + TRAILERS[id].tuning.restLength),
  ) + ROOF_GAP

/** Rounded translucent plate with the name centered; returns the texture and its width in meters. */
const drawSign = (text: string): { texture: CanvasTexture; width: number } => {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = `600 ${FONT_PX}px system-ui, sans-serif`
  ctx.font = font
  const h = CANVAS_PX
  const w = Math.ceil(ctx.measureText(text).width) + 2 * PADDING_PX
  canvas.width = w
  canvas.height = h
  ctx.fillStyle = 'rgb(0 0 0 / 0.2)'
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, h * 0.25)
  ctx.fill()
  ctx.font = font
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, w / 2, h / 2)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return { texture, width: (w / h) * SIGN_HEIGHT }
}

/**
 * Each vehicle's and trailer's name floating above its parking slot, always facing the camera. Sprites with a
 * canvas texture: one draw call each, no font loading; redrawn only when the language changes.
 */
export const ParkingSigns = ({ center, layout }: { center: Vec3; layout: SpawnLayout }) => {
  const lang = useLangStore((s) => s.lang)
  const y = useMemo(() => signY(layout), [layout])
  const signs = useMemo(
    () => [
      ...layout.slots.map((slot) => ({ slot, ...drawSign(vehicleName(lang, slot.id)) })),
      ...layout.trailerSlots.map((slot) => ({ slot, ...drawSign(translate(lang, `trailer.${slot.id}`)) })),
    ],
    [layout, lang],
  )
  useEffect(() => () => signs.forEach((s) => s.texture.dispose()), [signs])

  return (
    <group position={[center.x, center.y + y, center.z]}>
      {signs.map(({ slot, texture, width }) => (
        <sprite key={slot.id} position={[slot.center.x, 0, slot.center.z]} scale={[width, SIGN_HEIGHT, 1]}>
          <spriteMaterial map={texture} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
}
