import { useEffect } from 'react'
import { TRAILERS } from '@/game/trailer'
import { VEHICLES } from '@/game/vehicle'
import { useT, type MessageKey } from '@/i18n'
import { hotspotElements } from '@/scene/garage/HotspotProjector'
import { triggerHotspot } from '@/state/garageActions'
import { garageView, useGarageStore, type ShowHotspot } from '@/state/garageStore'

/**
 * White dots on the showroom's body, one per interaction the game has there (a door, a switch, the
 * lights): a click does it. Placed by the scene's projector, straight on the elements; a press on a
 * dot never turns the camera.
 */
export const HotspotDots = () => {
  const t = useT()
  const spots = useGarageStore((s) => s.hotspots)
  const vehicle = useGarageStore((s) => s.vehicle)
  const trailer = useGarageStore((s) => s.trailer)
  const tab = useGarageStore((s) => s.tab)
  // The dots are placed by a rendered frame: ask one once they exist.
  useEffect(() => garageView.invalidate(), [spots])
  if (!vehicle) return null
  const interior = tab === 'trailer' && trailer ? TRAILERS[trailer].spec.interior : VEHICLES[vehicle].spec.interior
  const label = (h: ShowHotspot): string =>
    h.kind === 'convert'
      ? t('garage.hotspot.convert')
      : h.kind === 'switch'
        ? t('garage.hotspot.switch', { name: t(`fitout.switch.${h.id}` as MessageKey) })
        : t('garage.hotspot.door', { name: t(`fitout.door.${h.id}` as MessageKey) })
  return (
    <div className="garage__hotspots">
      {spots.map((h, i) => (
        <button
          key={`${h.kind}:${h.id}`}
          ref={(el) => void (hotspotElements[i] = el)}
          className="garage__hotspot"
          aria-label={label(h)}
          title={label(h)}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => triggerHotspot(h, interior)}
        />
      ))}
    </div>
  )
}
