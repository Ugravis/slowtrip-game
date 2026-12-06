import { memo, useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { BLUEPRINT_LAYERS, boxCorners, cylinderPoints, partSpan, type Blueprint, type BlueprintLayer, type BlueprintPart } from '@/game/blueprint'
import type { Vec3 } from '@/game/core/math'
import { useT } from '@/i18n'

export type ViewId = 'side' | 'front' | 'top'
export type GridMode = 'off' | 'm' | 'sub'

type Axes = { u: ['x' | 'y' | 'z', 1 | -1]; v: ['x' | 'y' | 'z', 1 | -1]; depth: 'x' | 'y' | 'z' }

/** Screen axes of each view, from ground space: u right, v down. Side: front to the left; top: right side up. */
const AXES: Record<ViewId, Axes> = {
  side: { u: ['z', 1], v: ['y', -1], depth: 'x' },
  front: { u: ['x', -1], v: ['y', -1], depth: 'z' },
  top: { u: ['z', 1], v: ['x', -1], depth: 'y' },
}

/** Pixels per meter at full size: every vehicle is drawn at the same scale. */
export const PX_PER_M = 80
const MARGIN = 0.45
/** Room for the dimension lines, in meters. */
const DIM_ROOM = 0.45
/** Room right of the side view for its height dimension, in meters. */
const HEIGHT_ROOM = 0.7
const MARKER = 0.07
const MINOR = 0.25
/** Hover label: text size, padding, gap over the parts, in meters; the font is monospaced, each glyph this wide. */
const TIP_FONT = 0.15
const TIP_PAD = 0.05
const TIP_GAP = 0.08
const TIP_GLYPH = 0.6

/** The layer of the part under the pointer, if any. */
const layerAt = (e: PointerEvent): BlueprintLayer | null => {
  const g = (e.target as Element).closest('[data-layer]')
  return g ? (g.getAttribute('data-layer') as BlueprintLayer) : null
}

type Range = [number, number]

const signed = (span: Range, sign: 1 | -1): Range => (sign > 0 ? span : [-span[1], -span[0]])

/**
 * Axes of `view` with the front facing `facing`. Facing right: the side view shows the other side, the
 * top view turns half a turn (still seen from above); the front view stays.
 */
const axesOf = (view: ViewId, facing: Facing): Axes => {
  const a = AXES[view]
  if (facing === 'left' || view === 'front') return a
  return { ...a, u: [a.u[0], a.u[1] === 1 ? -1 : 1], v: view === 'top' ? [a.v[0], a.v[1] === 1 ? -1 : 1] : a.v }
}

export type Facing = 'left' | 'right'

const project = (axes: Axes, p: Vec3): [number, number] => {
  const { u, v } = axes
  return [p[u[0]] * u[1], p[v[0]] * v[1]]
}

/** Convex hull of points, counterclockwise (monotone chain). */
const hull = (pts: [number, number][]): [number, number][] => {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: [number, number][]) => {
    const out: [number, number][] = []
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop()
      out.push(q)
    }
    out.pop()
    return out
  }
  return [...half(p), ...half([...p].reverse())]
}

/** Coil spring between two points, drawn as a zigzag `radius` wide. */
const springPath = (a: [number, number], b: [number, number], radius: number): string => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-6) return ''
  const nx = -dy / len
  const ny = dx / len
  const coils = Math.max(3, Math.round(len / 0.06))
  let d = `M${a[0]} ${a[1]}`
  for (let i = 1; i < coils; i++) {
    const t = i / coils
    const s = i % 2 ? radius : -radius
    d += `L${a[0] + dx * t + nx * s} ${a[1] + dy * t + ny * s}`
  }
  return `${d}L${b[0]} ${b[1]}`
}

const Part = ({ axes, part }: { axes: Axes; part: BlueprintPart }) => {
  const { u, v, depth } = axes
  const rect = (): ReactNode => {
    const [u0, u1] = signed(partSpan(part, u[0]), u[1])
    const [v0, v1] = signed(partSpan(part, v[0]), v[1])
    return <rect x={u0} y={v0} width={u1 - u0} height={v1 - v0} rx={part.layer === 'wheel' ? 0.04 : 0} />
  }
  switch (part.shape) {
    case 'box': {
      if (!part.tiltX) return rect()
      const pts = hull(boxCorners(part.center, part.size, part.tiltX).map((c) => project(axes, c)))
      return <polygon points={pts.map((q) => q.join(',')).join(' ')} />
    }
    case 'cylinder': {
      if (part.tiltX) {
        const pts = hull(cylinderPoints(part).map((c) => project(axes, c)))
        return <polygon points={pts.map((q) => q.join(',')).join(' ')} />
      }
      if (part.axis !== depth) return rect()
      const [cx, cy] = project(axes, part.center)
      if (part.layer !== 'wheel') return <circle cx={cx} cy={cy} r={part.radius} />
      return (
        <g>
          <circle cx={cx} cy={cy} r={part.radius} />
          <circle cx={cx} cy={cy} r={part.radius * 0.62} className="bp-rim" />
          <circle cx={cx} cy={cy} r={0.03} className="bp-solid" />
        </g>
      )
    }
    case 'rod': {
      const a = project(axes, part.from)
      const b = project(axes, part.to)
      if (part.layer === 'suspension') {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) return <circle cx={a[0]} cy={a[1]} r={part.radius} />
        return <path d={springPath(a, b, part.radius)} className="bp-spring" />
      }
      return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={part.radius * 2} className="bp-rod" />
    }
    case 'belt': {
      // Seen from the side, its loop; otherwise the strip it covers.
      if (depth !== 'x') return rect()
      const d = part.path.map((q, i) => `${i ? 'L' : 'M'}${project(axes, { x: part.x, ...q }).join(' ')}`).join('')
      return <path d={`${d}Z`} style={{ strokeWidth: part.thickness }} className="bp-belt" />
    }
    case 'point': {
      const [x, y] = project(axes, part.at)
      // The center of mass: a yellow ball, as in the game.
      if (part.layer === 'centerOfMass') return <circle className="bp-dot" cx={x} cy={y} r={MARKER * 1.3} />
      return (
        <g className="bp-point">
          <circle cx={x} cy={y} r={MARKER} />
          <path d={`M${x - MARKER * 1.6} ${y}H${x + MARKER * 1.6}M${x} ${y - MARKER * 1.6}V${y + MARKER * 1.6}`} />
        </g>
      )
    }
  }
}

const gridPath = (u: Range, v: Range, step: number, skipMajor: boolean): string => {
  let d = ''
  const lines = (from: number, to: number, draw: (k: number) => string): void => {
    for (let k = Math.ceil(from / step - 1e-9); k * step <= to + 1e-9; k++) {
      if (skipMajor && Math.abs(k * step - Math.round(k * step)) < 1e-9) continue
      d += draw(k * step)
    }
  }
  lines(u[0], u[1], (x) => `M${x} ${v[0]}V${v[1]}`)
  lines(v[0], v[1], (y) => `M${u[0]} ${y}H${u[1]}`)
  return d
}

/** A dimension line from `a` to `b` (screen meters), its value written in the middle. */
const Dim = ({ a, b, value, vertical }: { a: [number, number]; b: [number, number]; value: number; vertical?: boolean }) => {
  const tick = 0.08
  const mx = (a[0] + b[0]) / 2
  const my = (a[1] + b[1]) / 2
  const ticks = vertical
    ? `M${a[0] - tick} ${a[1]}H${a[0] + tick}M${b[0] - tick} ${b[1]}H${b[0] + tick}`
    : `M${a[0]} ${a[1] - tick}V${a[1] + tick}M${b[0]} ${b[1] - tick}V${b[1] + tick}`
  return (
    <g className="bp-dim">
      <path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}${ticks}`} />
      <text
        x={vertical ? mx + 0.1 : mx}
        y={vertical ? my : my - 0.06}
        textAnchor={vertical ? 'start' : 'middle'}
        dominantBaseline={vertical ? 'middle' : 'auto'}
      >
        {value.toFixed(2)} m
      </text>
    </g>
  )
}

/** The meters a view takes on screen: the drawing, its margins and its dimension lines. */
export const viewBoxOf = (view: ViewId, blueprint: Blueprint, facing: Facing = 'left'): [Range, Range] => {
  const { u, v } = axesOf(view, facing)
  const { min, max } = blueprint
  const us = signed([min[u[0]], max[u[0]]], u[1])
  const vs = signed([min[v[0]], max[v[0]]], v[1])
  return [
    // Side and top share their horizontal range (stacked, aligned): both leave room for the height.
    [us[0] - MARGIN, us[1] + MARGIN + (view === 'front' ? 0 : HEIGHT_ROOM)],
    [vs[0] - MARGIN - (view === 'top' ? DIM_ROOM : 0), vs[1] + MARGIN + (view === 'top' ? 0 : DIM_ROOM)],
  ]
}

/** `box` grown to `size` meters (never shrunk), across centered on `midU` (the body), down on its own center. */
const grow = (box: [Range, Range], size: { width: number; height: number }, midU: number): [Range, Range] => {
  const around = (r: Range, len: number, mid: number): Range => {
    const half = Math.max(len, r[1] - r[0]) / 2
    return [mid - half, mid + half]
  }
  return [around(box[0], size.width, midU), around(box[1], size.height, (box[1][0] + box[1][1]) / 2)]
}

/** The part's name over every part of its layer in the view, centered, kept inside the view. */
const HoverTip = ({ axes, parts, text, box }: { axes: Axes; parts: BlueprintPart[]; text: string; box: [Range, Range] }) => {
  const { u, v } = axes
  let u0 = Infinity
  let u1 = -Infinity
  let top = Infinity
  for (const p of parts) {
    const su = signed(partSpan(p, u[0]), u[1])
    u0 = Math.min(u0, su[0])
    u1 = Math.max(u1, su[1])
    top = Math.min(top, signed(partSpan(p, v[0]), v[1])[0])
  }
  const width = text.length * TIP_FONT * TIP_GLYPH + TIP_PAD * 2
  const height = TIP_FONT + TIP_PAD * 2
  const x = Math.min(Math.max((u0 + u1) / 2 - width / 2, box[0][0]), box[0][1] - width)
  const y = Math.max(top - TIP_GAP - height, box[1][0])
  return (
    <g className="bp-tip" aria-hidden>
      <rect x={x} y={y} width={width} height={height} rx={0.04} />
      <text x={x + width / 2} y={y + height / 2} textAnchor="middle" dominantBaseline="central">
        {text}
      </text>
    </g>
  )
}

/**
 * One orthographic view of a blueprint, in meters (viewBox), drawn at `PX_PER_M`. Each layer is a group
 * classed `bp-l-<layer>`: the page's stylesheet colors and dims them. Hovered (tapped on touch), a part's
 * layer stands out, the others fade, its name over it.
 */
export const OrthoView = memo(function OrthoView({
  view,
  blueprint,
  wheelBase,
  axleSpan,
  grid,
  title,
  frame,
  facing = 'left',
}: {
  view: ViewId
  blueprint: Blueprint
  wheelBase: number
  /** Front axle to the rear axle or bogie center, chassis Z: where the wheelbase dimension goes. */
  axleSpan: Range
  grid: GridMode
  title: string
  /** Meters to show around the drawing, centered on it: the grid fills them (a frame bigger than the view). */
  frame?: { width: number; height: number }
  /** Where the front points, in the side and top views. */
  facing?: Facing
}) {
  const axes = axesOf(view, facing)
  const { u, v } = axes
  const { min, max } = blueprint
  const us = signed([min[u[0]], max[u[0]]], u[1])
  const vs = signed([min[v[0]], max[v[0]]], v[1])
  const natural = viewBoxOf(view, blueprint, facing)
  const box = frame ? grow(natural, frame, (us[0] + us[1]) / 2) : natural
  const width = box[0][1] - box[0][0]
  const height = box[1][1] - box[1][0]
  const t = useT()
  const [hover, setHover] = useState<BlueprintLayer | null>(null)
  const byLayer = useMemo(
    () => BLUEPRINT_LAYERS.map((layer) => ({ layer, parts: blueprint.parts.filter((p) => p.layer === layer) })).filter((l) => l.parts.length),
    [blueprint],
  )
  // Drawn once per blueprint and view (`axes` follows them): a hover only switches classes.
  const drawn = useMemo(
    () =>
      byLayer.map(({ layer, parts }) => ({
        layer,
        parts,
        node: parts.map((p, i) => <Part key={i} axes={axes} part={p} />),
      })),
    [byLayer, view, facing],
  )
  const hovered = hover ? drawn.find((l) => l.layer === hover) : undefined
  const below = vs[1] + DIM_ROOM * 0.7

  return (
    <figure className="bp-view">
      <svg
        viewBox={`${box[0][0]} ${box[1][0]} ${width} ${height}`}
        style={{ width: width * PX_PER_M }}
        role="img"
        aria-label={title}
        data-hover={hovered ? '' : undefined}
        onPointerOver={(e) => e.pointerType !== 'touch' && setHover(layerAt(e))}
        onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
        // Touch: a tap shows the part, a tap beside it hides it.
        onPointerDown={(e) => e.pointerType === 'touch' && setHover(layerAt(e))}
      >
        {grid !== 'off' && (
          <g className="bp-grid">
            {grid === 'sub' && <path className="bp-grid-minor" d={gridPath(box[0], box[1], MINOR, true)} />}
            <path d={gridPath(box[0], box[1], 1, false)} />
          </g>
        )}
        {/* Ground line (side, front) or center line (top, front). */}
        {view !== 'top' && <path className="bp-ground" d={`M${box[0][0]} 0H${box[0][1]}`} />}
        {view !== 'side' && <path className="bp-axis" d={view === 'top' ? `M${box[0][0]} 0H${box[0][1]}` : `M0 ${box[1][0]}V${box[1][1]}`} />}
        {drawn.map(({ layer, node }) => (
          <g key={layer} className={`bp-l bp-l-${layer}${layer === hover ? ' is-hot' : ''}`} data-layer={layer}>
            {node}
          </g>
        ))}
        {view === 'side' && <Dim a={[us[0], below]} b={[us[1], below]} value={us[1] - us[0]} />}
        {view === 'side' && <Dim a={[us[1] + 0.15, 0]} b={[us[1] + 0.15, vs[0]]} value={-vs[0]} vertical />}
        {view === 'front' && <Dim a={[us[0], below]} b={[us[1], below]} value={us[1] - us[0]} />}
        {view === 'top' && axleSpan[1] > axleSpan[0] && (
          <Dim a={[signed(axleSpan, u[1])[0], vs[0] - DIM_ROOM * 0.6]} b={[signed(axleSpan, u[1])[1], vs[0] - DIM_ROOM * 0.6]} value={wheelBase} />
        )}
        <text className="bp-view-title" x={box[0][0] + 0.1} y={box[1][0] + 0.22}>
          {title}
        </text>
        {hovered && <HoverTip axes={axes} parts={hovered.parts} text={t(`bp.layer.${hovered.layer}`)} box={box} />}
      </svg>
    </figure>
  )
})
