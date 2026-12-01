import { useEffect, useRef } from 'react'
import { useT } from '@/i18n'
import { vehicleTelemetry } from '@/state/vehicleStore'
import './DamageToast.css'

/** Seconds the message stays up after the last hit. */
const SHOW_TIME = 1.8
/** Hits closer than `SHOW_TIME` add up; below this total, in points, nothing shows. */
const MIN_SHOWN = 10

/**
 * Driving, top center: a short red note each time the vehicle takes damage, with what it cost.
 * Polled each frame; written to the DOM only when a hit lands or the note expires.
 */
export const DamageToast = () => {
  const t = useT()
  const boxRef = useRef<HTMLDivElement>(null)
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    let frame = 0
    let id = vehicleTelemetry.id
    let seen = vehicleTelemetry.damageHits
    let total = 0
    let until = 0
    const tick = (): void => {
      frame = requestAnimationFrame(tick)
      const box = boxRef.current
      if (!box) return
      const now = performance.now() / 1000
      const { id: current, damageHits, lastDamage } = vehicleTelemetry
      // Another vehicle: its count is not this one's.
      if (current !== id) {
        id = current
        seen = damageHits
      }
      if (damageHits !== seen) {
        seen = damageHits
        total = now < until ? total + lastDamage : lastDamage
        until = now + SHOW_TIME
        if (total >= MIN_SHOWN) {
          box.textContent = tRef.current('damage.toast', { n: Math.round(total) })
          box.classList.add('is-shown')
        }
      } else if (until && now >= until) {
        until = 0
        total = 0
        box.classList.remove('is-shown')
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <div className="damage-toast" ref={boxRef} role="status" />
}
