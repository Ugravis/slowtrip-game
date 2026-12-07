import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { createPortal } from 'react-dom'
import { BLUEPRINT_LAYERS, type BlueprintLayer } from '@/game/blueprint'
import { dragOrbit, zoomOrbit } from '@/game/camera/garageCamera'
import type { TrailerUnitId } from '@/game/trailer'
import type { VehicleUnitId } from '@/game/vehicle'
import { useT, type MessageKey } from '@/i18n'
import { Showroom } from '@/scene/garage/Showroom'
import { garageView, useGarageStore } from '@/state/garageStore'
import { LegendPanel } from '@/ui/blueprints/LegendPanel'
import { layerCss } from '@/ui/blueprints/layerStyle'
import { CursorArrow } from '@/ui/quick/Crosshair'
import { BlueprintSlide, slideFrame, useDrawing } from './GarageBlueprint'
import { HotspotDots } from './HotspotDots'

/** Zoom per wheel pixel: exponential, the same feel at any distance. */
const WHEEL_ZOOM = 0.0015
/** Pixels a press may move and still be a click: past it, a stand-in cursor even if the lock was refused. */
const CLICK_SLOP = 4
/** Horizontal swipe, in pixels, that turns a blueprint slide. */
const SWIPE = 50

/** What the blueprints keep in full while the fit-out is unfolded. */
const FITOUT_LAYERS: readonly BlueprintLayer[] = ['fitout', 'bay', 'cargo']

/** The 3D view first, then the blueprint's side, top and front views; after the last, the first again. */
const SLIDES = ['3d', 'side', 'top', 'front'] as const
type Slide = (typeof SLIDES)[number]
const SLIDE_NAMES: Record<Slide, MessageKey> = { '3d': 'garage.slide.view3d', side: 'bp.view.side', top: 'bp.view.top', front: 'bp.view.front' }

/** Place of slide `i` with `index` shown, in slide widths: the one before at -1, the others after. */
const placeOf = (i: number, index: number): number => ((i - index + SLIDES.length + 1) % SLIDES.length) - 1

/**
 * The showroom, orbited. As in the game, a mouse drag holds the mouse: the cursor hides and a stand-in
 * stays where it was pressed; the wheel zooms. Touch: one finger turns, two pinch. A spinner covers it
 * until its shaders are compiled, so it appears whole.
 */
const ShowroomSlide = () => {
  const t = useT()
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef(0)
  const travel = useRef(0)
  const [held, setHeld] = useState<{ x: number; y: number } | null>(null)
  const [ready, setReady] = useState(false)
  const press = useRef<{ x: number; y: number } | null>(null)
  const onReady = useCallback(() => setReady(true), [])

  const spread = (): number => {
    const [a, b] = [...pointers.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return
      const at = { x: e.clientX, y: e.clientY }
      press.current = at
      travel.current = 0
      // Captured too: if the browser refuses the lock, the drag still follows the mouse out of the frame.
      e.currentTarget.setPointerCapture(e.pointerId)
      // As in the game: once held, the real cursor hides and the stand-in shows at once where it was.
      void Promise.resolve(e.currentTarget.requestPointerLock()).then(
        () => {
          if (press.current === at) setHeld(at)
          else if (document.pointerLockElement) document.exitPointerLock()
        },
        () => {},
      )
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    pinch.current = spread()
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const cam = garageView.camera
    if (!cam) return
    if (e.pointerType === 'mouse') {
      if (!press.current) return
      travel.current += Math.hypot(e.movementX, e.movementY)
      if (travel.current > CLICK_SLOP && !held) setHeld(press.current)
      dragOrbit(cam, e.movementX, e.movementY)
      garageView.invalidate()
      return
    }
    const last = pointers.current.get(e.pointerId)
    if (!last) return
    if (pointers.current.size === 1) dragOrbit(cam, e.clientX - last.x, e.clientY - last.y)
    last.x = e.clientX
    last.y = e.clientY
    if (pointers.current.size === 2) {
      const d = spread()
      if (pinch.current > 0 && d > 0) zoomOrbit(cam, pinch.current / d)
      pinch.current = d
    }
    garageView.invalidate()
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      press.current = null
      setHeld(null)
      if (document.pointerLockElement) document.exitPointerLock()
      return
    }
    pointers.current.delete(e.pointerId)
    pinch.current = spread()
  }

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const cam = garageView.camera
    if (!cam) return
    zoomOrbit(cam, Math.exp(e.deltaY * WHEEL_ZOOM))
    garageView.invalidate()
  }

  return (
    <div
      className={`garage__showroom ${ready ? 'is-ready' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <Showroom onReady={onReady} />
      {ready && <HotspotDots />}
      {!ready && <span className="garage__spinner" role="status" aria-label={t('garage.loading')} />}
      {/* On the page's body: inside the sliding frame (a transform), a fixed position would be off. */}
      {held && createPortal(<CursorArrow at={held} className="garage__cursor" />, document.body)}
    </div>
  )
}

/**
 * The left frame: an endless carousel of the showroom and the blueprint's views, arrows on its sides and
 * dots at its foot. Unfolding an option brings the showroom back, to frame the part. The blueprint's
 * legend sits folded in the corner of its slides.
 */
export const GarageViewer = ({ vehicle, trailer }: { vehicle: VehicleUnitId; trailer: TrailerUnitId | null }) => {
  const t = useT()
  // `from`: the slide shown before, to slide only the neighbors (the others jump, unseen).
  const [{ index, from }, setShown] = useState({ index: 0, from: 0 })
  const [dimmed, setDimmed] = useState<ReadonlySet<BlueprintLayer>>(() => new Set())
  const drawing = useDrawing(vehicle, trailer)
  const css = useMemo(() => layerCss(dimmed), [dimmed])
  const swipe = useRef<number | null>(null)
  // The frame's size: the blueprint's scale and grid follow it.
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const frame = useMemo(() => slideFrame(drawing, size), [drawing, size])

  const go = useCallback((next: number) => setShown((s) => ({ index: (next + SLIDES.length) % SLIDES.length, from: s.index })), [])

  useEffect(
    () =>
      useGarageStore.subscribe((s, prev) => {
        if (s.focusToken !== prev.focusToken && s.focus !== 'overview') go(0)
        // The fit-out is the subject: the blueprints keep it and the load bay, the rest goes faint.
        if (s.focus === 'fitout' && prev.focus !== 'fitout') setDimmed(new Set(BLUEPRINT_LAYERS.filter((l) => !FITOUT_LAYERS.includes(l))))
        else if (s.focus !== 'fitout' && prev.focus === 'fitout') setDimmed(new Set())
      }),
    [go],
  )

  const toggleLayers = useCallback((layers: readonly BlueprintLayer[], show: boolean) => {
    setDimmed((d) => {
      const next = new Set(d)
      for (const l of layers) {
        if (show) next.delete(l)
        else next.add(l)
      }
      return next
    })
  }, [])
  const showOnly = useCallback((layers: readonly BlueprintLayer[]) => setDimmed(new Set(BLUEPRINT_LAYERS.filter((l) => !layers.includes(l)))), [])

  return (
    <div ref={box} className="garage__viewer">
      <style>{css}</style>
      {SLIDES.map((id, i) => {
        const place = placeOf(i, index)
        const jump = Math.abs(place - placeOf(i, from)) > 1
        const shown = i === index
        return (
          <div
            key={id}
            className="garage__slide"
            style={{ transform: `translateX(${place * 100}%)`, transition: jump ? 'none' : undefined }}
            aria-hidden={!shown}
            inert={!shown}
            onPointerDown={id === '3d' ? undefined : (e) => (swipe.current = e.clientX)}
            onPointerUp={
              id === '3d'
                ? undefined
                : (e) => {
                    const dx = swipe.current === null ? 0 : e.clientX - swipe.current
                    swipe.current = null
                    if (Math.abs(dx) > SWIPE) go(index + (dx < 0 ? 1 : -1))
                  }
            }
          >
            {id === '3d' ? (
              <ShowroomSlide />
            ) : (
              <>
                <BlueprintSlide view={id} drawing={drawing} frame={frame} />
                <LegendPanel dimmed={dimmed} onToggle={toggleLayers} onShow={showOnly} startOpen={false} />
              </>
            )}
          </div>
        )
      })}
      <button className="garage__arrow garage__arrow--prev" aria-label={t('garage.slide.prev')} onClick={() => go(index - 1)}>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <button className="garage__arrow garage__arrow--next" aria-label={t('garage.slide.next')} onClick={() => go(index + 1)}>
        <ChevronRight size={18} aria-hidden />
      </button>
      <div className="garage__dots" role="tablist">
        {SLIDES.map((id, i) => (
          <button
            key={id}
            role="tab"
            aria-selected={i === index}
            className={`garage__dot-nav ${i === index ? 'is-on' : ''}`}
            aria-label={t('garage.slide.goto', { name: t(SLIDE_NAMES[id]) })}
            title={t(SLIDE_NAMES[id])}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  )
}
