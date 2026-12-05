import type { Vec3 } from '@/game/core/math'
import { subtractRect, type InteriorSpec, type Rect } from './interiorSpec'

export type Axis = 'x' | 'y' | 'z'

/** A box face, or part of one: on the plane `axis` = `at`, facing `sign` along it, `rect` in its (u, v). */
export interface Panel {
  axis: Axis
  sign: 1 | -1
  at: number
  rect: Rect
}

/** In-plane axes of a face across `axis`: u, then v. */
export const PLANE_AXES: Record<Axis, [Axis, Axis]> = { x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y'] }

interface Volume {
  center: Vec3
  halfExtents: Vec3
}

const EPS = 1e-4
/** A box reaching at least this far past a face covers it. */
const REACH = 1e-3

/** A hole in the plane `axis` = `at` (a doorway), whichever way the face looks. */
export interface Hole {
  axis: Axis
  at: number
  rect: Rect
}

/** The doorways of an interior, as holes in the body's outer faces. */
export const openingHoles = (spec: InteriorSpec): Hole[] =>
  spec.openings.map((o) => ({
    axis: o.wall === 'rear' ? 'z' : 'x',
    at: o.wall === 'rear' ? spec.outer.rear : o.wall === 'right' ? spec.outer.right : spec.outer.left,
    // On a side wall u is Z, at the rear X: the opening's span either way; v is Y.
    rect: { u0: o.from, u1: o.to, v0: o.bottom, v1: o.top },
  }))

/**
 * The faces of `volumes`, less where another volume meets them (a face inside the body, between two of
 * its boxes) and less `holes`: what is left of the body's skin.
 */
export const shellPanels = (volumes: readonly Volume[], holes: readonly Hole[] = []): Panel[] => {
  const out: Panel[] = []
  for (const v of volumes) {
    for (const axis of ['x', 'y', 'z'] as const) {
      const [ua, va] = PLANE_AXES[axis]
      for (const sign of [-1, 1] as const) {
        const at = v.center[axis] + sign * v.halfExtents[axis]
        let rects: Rect[] = [
          { u0: v.center[ua] - v.halfExtents[ua], u1: v.center[ua] + v.halfExtents[ua], v0: v.center[va] - v.halfExtents[va], v1: v.center[va] + v.halfExtents[va] },
        ]
        for (const o of volumes) {
          if (o === v) continue
          const lo = o.center[axis] - o.halfExtents[axis]
          const hi = o.center[axis] + o.halfExtents[axis]
          // The other box spans the space just outside this face.
          const covers = sign > 0 ? lo <= at + EPS && hi >= at + REACH : hi >= at - EPS && lo <= at - REACH
          if (!covers) continue
          rects = subtractRect(rects, {
            u0: o.center[ua] - o.halfExtents[ua],
            u1: o.center[ua] + o.halfExtents[ua],
            v0: o.center[va] - o.halfExtents[va],
            v1: o.center[va] + o.halfExtents[va],
          })
        }
        for (const h of holes) if (h.axis === axis && Math.abs(h.at - at) < 0.01) rects = subtractRect(rects, h.rect)
        for (const rect of rects) out.push({ axis, sign, at, rect })
      }
    }
  }
  return out
}
