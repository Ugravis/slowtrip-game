import type { Vec3 } from '@/game/core/math'
import { wallPoint, type InteriorSpec } from '@/game/interior'

/** What a showroom dot does: the in-game interaction it stands for. */
export type HotspotKind = 'door' | 'fixture' | 'switch' | 'convert'

/** A clickable dot on the showroom's body: `index` is the opening, fixture door or switch of the interior it drives. */
export interface Hotspot {
  kind: HotspotKind
  /** The opening's, fixture's or switch's id (`side`, `shower`, `hob`...); 'convert' for the folding seats. */
  id: string
  index: number
  /** Chassis space; the showroom puts the world point beside it. */
  at: Vec3
}

/** How far out of the wall a door's dot floats, so it sits on the leaf and not in it. */
const DOT_OFFSET = 0.12

/**
 * What the garage lets you drive on a room, as dots: each doorway (opened and closed in game by the
 * action key), each switch (hob, lamp), each door inside (a shower's) and the seats that fold into a bed.
 */
export const hotspotsOf = (interior: InteriorSpec | undefined): Hotspot[] => {
  const out: Hotspot[] = []
  const flat = { x: 0, z: 0 }
  interior?.openings.forEach((o, index) => {
    wallPoint(interior, o.wall, (o.from + o.to) / 2, DOT_OFFSET, flat)
    out.push({ kind: 'door', id: o.id, index, at: { x: flat.x, y: (o.bottom + o.top) / 2, z: flat.z } })
  })
  interior?.switches?.forEach((s, index) => {
    const g = s.glow[0]!.center
    out.push({ kind: 'switch', id: s.id, index, at: { x: g.x, y: g.y + 0.1, z: g.z } })
  })
  interior?.fixtures?.forEach((f, index) => {
    out.push({ kind: 'fixture', id: f.id, index, at: { x: (f.pivot.x + f.end.x) / 2, y: (f.top + f.bottom) / 2, z: (f.pivot.z + f.end.z) / 2 } })
  })
  if (interior?.convert) out.push({ kind: 'convert', id: 'convert', index: 0, at: interior.convert.at })
  return out
}
