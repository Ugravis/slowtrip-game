import { useEffect, useRef, useState } from 'react'
import { inputManager } from '@/game/input'
import { BAR_MAX, BAR_MIN } from '@/game/towbar'
import type { VehicleUnitId } from '@/game/vehicle'
import { useT } from '@/i18n'
import { useNames } from '@/ui/useNames'
import { barLinks, barOffers, useTowBarStore, type BarLink, type BarOffer } from '@/state/towBarStore'
import { useVehicleStore, vehicleTelemetry } from '@/state/vehicleStore'
import { vehicleTowPoints } from '@/state/winchStore'
import './WinchPanel.css'

const POLL_MS = 200
const DRAG_POLL_MS = 100
/** The active vehicle pulls a braked one: moving faster than this (m/s), or its pedal pressed with the engine running. */
const DRAG_SPEED = 0.3

/** Eye to eye, flat: what the bar's arms were set to when hooked. */
const barLength = (l: BarLink): number => {
  const eye = vehicleTowPoints[l.towed][l.towedEye]!.carrier!.mount
  return Math.hypot(l.apex.x - eye.x, l.apex.z - eye.z)
}

/**
 * Tow bar menu, with the winch's above the vehicle bar, in its look: while picking, how many eyes are in
 * reach; hooked, a row per bar on the active vehicle (the vehicle at the other end, the bar's length and
 * that vehicle's parking brake, blinking while the active vehicle pulls against it). The button cancels the
 * picking or takes the bars off.
 */
export const TowBarPanel = ({ touch }: { touch: boolean }) => {
  const t = useT()
  const names = useNames()
  const active = useVehicleStore((s) => s.active)
  const vehicles = useVehicleStore((s) => s.vehicles)
  const setHandbrake = useVehicleStore((s) => s.setHandbrake)
  const picking = useTowBarStore((s) => s.picking)
  // Re-read the bars whenever one is hooked or taken off.
  useTowBarStore((s) => s.version)
  const [inReach, setInReach] = useState(0)
  const panel = useRef<HTMLDivElement>(null)

  // Eyes in reach while picking, five times a second.
  useEffect(() => {
    if (!picking) return
    const list: BarOffer[] = []
    const poll = (): void => setInReach(barOffers(useVehicleStore.getState().active, list))
    poll()
    const id = window.setInterval(poll, POLL_MS)
    return () => window.clearInterval(id)
  }, [picking])

  const links = barLinks.filter((l) => l.tractor === active || l.towed === active)
  const hooked = links.length > 0

  // Like the winch's: a braked vehicle's P blinks while the active vehicle pulls or pushes against it.
  useEffect(() => {
    if (!hooked) return
    const id = window.setInterval(() => {
      const pulling = Math.abs(vehicleTelemetry.speed) > DRAG_SPEED || (vehicleTelemetry.engineRunning && inputManager.readAxes().forward !== 0)
      for (const el of panel.current?.querySelectorAll<HTMLElement>('.winch-brake') ?? []) el.classList.toggle('is-dragged', pulling)
    }, DRAG_POLL_MS)
    return () => window.clearInterval(id)
  }, [hooked])

  if (!picking && !hooked) return null
  const store = useTowBarStore.getState()

  const brake = (id: VehicleUnitId) => {
    const on = vehicles[id].handbrake
    return (
      <button
        className={`winch-brake ${on ? 'is-on' : ''}`}
        aria-pressed={on}
        title={t('tow.brake', { vehicle: names.vehicle(id) })}
        onClick={() => setHandbrake(id, !on)}
      >
        P
      </button>
    )
  }

  return (
    <div ref={panel} className={`winch-panel ${touch ? 'winch-panel--touch' : ''}`}>
      <div className="winch-panel__head">
        <span className="winch-panel__title">{t('towBar.hook')}</span>
      </div>
      <div className="winch-panel__rows">
        {picking ? (
          <div className="winch-row is-active">
            <span className="winch-row__hint">
              {inReach > 0
                ? `${t(touch ? 'towBar.pickTouch' : 'towBar.pick')} · ${t('towBar.inReach', { count: inReach })}`
                : t('towBar.none', { min: BAR_MIN, max: BAR_MAX })}
            </span>
          </div>
        ) : (
          links.map((l) => {
            const tows = l.tractor === active
            const other = tows ? l.towed : l.tractor
            return (
              <div key={`${l.tractor}-${l.towed}`} className="winch-row is-active">
                <span className="winch-row__name winch-row__name--wide">
                  {t(tows ? 'towBar.tows' : 'towBar.towedBy')}
                  <span className="winch-row__towed" title={names.vehicle(other)}>
                    {names.vehicle(other)}
                  </span>
                </span>
                <span className="winch-row__idle">{t('towBar.length', { length: barLength(l).toFixed(1) })}</span>
                {brake(other)}
              </div>
            )
          })
        )}
      </div>
      <div className="winch-panel__actions">
        <button onClick={picking ? store.togglePicking : store.detachActive}>{t(picking ? 'winch.cancel' : 'towBar.unhook')}</button>
      </div>
    </div>
  )
}
