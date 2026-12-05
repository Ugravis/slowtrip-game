import { useLayoutEffect, useRef } from 'react'

/**
 * Pincushion strength: each edge's middle bows in by half this share of the edge's own length (0.01: 2.8 px
 * on a 560 px long edge). Proportional to the edge, so a small panel curves as much as a large one, and
 * the same on all four sides, centered on the panel.
 */
const STRENGTH = 0.010
/** Corner rounding, in pixels. */
const RADIUS = 10

/**
 * Outline of a w × h pincushion: every edge curves in toward the center (control point `bx` in on
 * the left and right edges, `by` on the top and bottom ones), with rounded corners. Symmetric about the center.
 */
export const pincushionPath = (w: number, h: number): string => {
  const r = Math.min(RADIUS, w / 4, h / 4)
  // A quadratic curve's middle sits halfway to its control point. Left and right edges are h long.
  const bx = STRENGTH * h
  const by = STRENGTH * w
  const f = (n: number): string => n.toFixed(1)
  return [
    `M ${f(r)} 0`,
    `Q ${f(w / 2)} ${f(by)} ${f(w - r)} 0`,
    `Q ${f(w)} 0 ${f(w)} ${f(r)}`,
    `Q ${f(w - bx)} ${f(h / 2)} ${f(w)} ${f(h - r)}`,
    `Q ${f(w)} ${f(h)} ${f(w - r)} ${f(h)}`,
    `Q ${f(w / 2)} ${f(h - by)} ${f(r)} ${f(h)}`,
    `Q 0 ${f(h)} 0 ${f(h - r)}`,
    `Q ${f(bx)} ${f(h / 2)} 0 ${f(r)}`,
    `Q 0 0 ${f(r)} 0 Z`,
  ].join(' ')
}

/**
 * The quick menu panel's glass: tint and blur cut to a slight pincushion (`clip-path`), its border
 * drawn on the same outline. Reshaped only when the panel's size changes; the text stays above it,
 * untouched.
 */
export const PincushionFrame = () => {
  const frame = useRef<HTMLDivElement>(null)
  const border = useRef<SVGPathElement>(null)
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const shape = (): void => {
      const d = pincushionPath(el.offsetWidth, el.offsetHeight)
      el.style.clipPath = `path('${d}')`
      border.current?.setAttribute('d', d)
    }
    shape()
    const observer = new ResizeObserver(shape)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <div ref={frame} className="quick-menu__frame" aria-hidden />
      <svg className="quick-menu__outline" aria-hidden>
        <path ref={border} />
      </svg>
    </>
  )
}
