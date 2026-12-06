import type { Suspension, TrailerTraits, VehicleTraits } from '@/game/blueprint'
import type { MessageKey, Params } from '@/i18n'

export type Traits = VehicleTraits | TrailerTraits
export type ItemKind = Traits['kind']
/** Top row: everything, vehicles only, or trailers only. */
export type KindFilter = 'all' | ItemKind

/** One pill: a test on an item's traits (false for the other kind's). */
export interface FilterOption {
  id: string
  label: MessageKey
  params?: Params
  test: (t: Traits) => boolean
}

export interface FilterGroup {
  id: string
  label: MessageKey
  options: FilterOption[]
}

const onVehicle =
  (f: (t: VehicleTraits) => boolean) =>
  (t: Traits): boolean =>
    t.kind === 'vehicle' && f(t)
const onTrailer =
  (f: (t: TrailerTraits) => boolean) =>
  (t: Traits): boolean =>
    t.kind === 'trailer' && f(t)

const isFifth = (t: VehicleTraits): boolean => t.hitch?.startsWith('fifth') ?? false

/** From this many axles on, one pill for them all. */
export const MANY_AXLES = 5

const axleOptions = (traits: Traits[]): FilterOption[] =>
  [...new Set(traits.map((t) => Math.min(t.axleCount, MANY_AXLES)))]
    .sort((a, b) => a - b)
    .map((n) =>
      n === MANY_AXLES
        ? { id: `${n}+`, label: 'bp.axles.many', params: { n }, test: (t) => t.axleCount >= n }
        : { id: String(n), label: n === 1 ? 'bp.axles.one' : 'bp.axles', params: { n }, test: (t) => t.axleCount === n },
    )

/** Suspension pills: a tracked one by its springs (coils as independent ones), bogies aside (an equipment pill). */
const SUSPENSIONS: Record<SuspensionPill, readonly Suspension[]> = {
  independent: ['independent', 'tracksCoil', 'tracksBogie'],
  solidAxle: ['solidAxle'],
  torsion: ['tracksTorsion', 'tracksBogieTorsion'],
  none: ['tracksRigid'],
}
type SuspensionPill = 'independent' | 'solidAxle' | 'torsion' | 'none'

/**
 * Pill groups, built from the fleet: an option only shows when some item has it, a group when it offers
 * a choice. A pill looks at vehicles, trailers or both. Cumulative, the selected pills of a group add up
 * (any of them) and the groups narrow down.
 */
export const buildFilterGroups = (traits: Traits[]): FilterGroup[] => {
  const groups: FilterGroup[] = [
    {
      id: 'category',
      label: 'bp.filter.category',
      options: (['car', 'offroad', 'van', 'truck', 'tracked', 'articulated'] as const).map((c) => ({ id: c, label: `bp.category.${c}`, test: onVehicle((t) => t.category === c) })),
    },
    {
      id: 'use',
      label: 'bp.filter.use',
      options: [
        ...(['work', 'military'] as const).map((u) => ({ id: u, label: `bp.use.${u}` as const, test: onVehicle((t) => t.use === u) })),
        ...(['goods', 'vehicles', 'liquid'] as const).map((u) => ({ id: u, label: `bp.use.${u}` as const, test: onTrailer((t) => t.use === u) })),
        // Lived in: a room fitted out, whatever it carries.
        { id: 'fitout', label: 'bp.equip.fitout', test: (t) => t.fitout },
      ],
    },
    {
      id: 'suspension',
      label: 'bp.filter.suspension',
      options: (Object.keys(SUSPENSIONS) as SuspensionPill[]).map((s) => ({ id: s, label: `bp.suspensionPill.${s}`, test: onVehicle((t) => SUSPENSIONS[s].includes(t.suspension)) })),
    },
    {
      id: 'drive',
      label: 'bp.filter.drive',
      options: [
        { id: '2wd', label: 'bp.drive.2wd', test: onVehicle((t) => !t.allWheelDrive) },
        { id: 'awd', label: 'bp.drive.awd', test: onVehicle((t) => t.allWheelDrive) },
        { id: 'diffLock', label: 'bp.drive.diffLock', test: onVehicle((t) => t.diffLock) },
        { id: 'lowRange', label: 'bp.drive.lowRange', test: onVehicle((t) => t.lowRange) },
        { id: 'unibody', label: 'bp.construction.unibody', test: onVehicle((t) => t.construction === 'unibody') },
        { id: 'ladder', label: 'bp.construction.ladder', test: onVehicle((t) => t.construction === 'ladder') },
      ],
    },
    {
      id: 'transmission',
      label: 'bp.filter.transmission',
      options: (['mechanical', 'hydrostatic'] as const).map((m) => ({ id: m, label: `bp.transmission.${m}`, test: onVehicle((t) => t.transmission === m) })),
    },
    { id: 'axles', label: 'bp.filter.axles', options: axleOptions(traits) },
    {
      id: 'equipment',
      label: 'bp.filter.equipment',
      options: [
        { id: 'winch', label: 'bp.equip.winch', test: onVehicle((t) => t.winches > 0) },
        { id: 'hitch', label: 'bp.equip.hitch', test: onVehicle((t) => t.hitch !== null && !isFifth(t)) },
        { id: 'fifth', label: 'bp.equip.fifth', test: onVehicle(isFifth) },
        { id: 'gooseneck', label: 'trailer.hitch.gooseneck', test: onVehicle((t) => t.gooseneck) },
        { id: 'cargo', label: 'bp.equip.cargo', test: onVehicle((t) => t.cargo) },
        { id: 'rearSteer', label: 'bp.equip.rearSteer', test: onVehicle((t) => t.rearSteer) },
        { id: 'rams', label: 'bp.equip.rams', test: onVehicle((t) => t.rams) },
        { id: 'beacons', label: 'bp.equip.beacons', test: onVehicle((t) => t.beacons) },
        { id: 'bogies', label: 'bp.equip.bogies', test: onVehicle((t) => t.bogies) },
      ],
    },
    {
      id: 'coupler',
      label: 'bp.filter.coupler',
      options: (['ball', 'hook', 'fifthLow', 'fifthHigh', 'gooseneck'] as const).map((c) => ({ id: c, label: `trailer.hitch.${c}`, test: onTrailer((t) => t.coupler === c) })),
    },
  ]
  return groups
    .map((g) => ({ ...g, options: g.options.filter((o) => traits.some(o.test)) }))
    .filter((g) => g.options.length > 1)
}

/** Selected pill ids per group id. */
export type Selection = Record<string, readonly string[]>

/** Pressing a pill: cumulative, it joins (or leaves) the selection; otherwise it is the only one picked. */
export const togglePill = (selection: Selection, group: string, option: string, cumulative: boolean): Selection => {
  const on = selection[group]?.includes(option) ?? false
  if (!cumulative) return on ? {} : { [group]: [option] }
  const picked = selection[group] ?? []
  return { ...selection, [group]: on ? picked.filter((o) => o !== option) : [...picked, option] }
}

/** Pressed pills, the item shows when it passes them: `any` of each group's (and every group), `all` of them. */
export type MatchMode = 'single' | 'any' | 'all'

/** Takes the pill out of a selection, wherever it is. */
export const dropPill = (selection: Selection, group: string, option: string): Selection =>
  selection[group]?.includes(option) ? { ...selection, [group]: selection[group]!.filter((o) => o !== option) } : selection

/**
 * Whether the item shows: of the kind, failing every excluded pill, and passing the included ones as `mode`
 * says. A pill that only looks at the other kind fails the item.
 */
export const matches = (groups: FilterGroup[], include: Selection, exclude: Selection, mode: MatchMode, kind: KindFilter, t: Traits): boolean => {
  if (kind !== 'all' && t.kind !== kind) return false
  const picked = (sel: Selection, g: FilterGroup) => g.options.filter((o) => sel[g.id]?.includes(o.id))
  if (groups.some((g) => picked(exclude, g).some((o) => o.test(t)))) return false
  return groups.every((g) => {
    const on = picked(include, g)
    return on.length === 0 || (mode === 'all' ? on.every((o) => o.test(t)) : on.some((o) => o.test(t)))
  })
}

export type SortKey = 'fleet' | 'mass' | 'length'
export type SortDir = 'asc' | 'desc'

/** `list` comes in fleet order (vehicles, lightest first, then trailers). */
export const sortItems = <T extends { traits: Traits; length: number }>(list: T[], key: SortKey, dir: SortDir): T[] => {
  const sorted = key === 'fleet' ? [...list] : [...list].sort((a, b) => (key === 'mass' ? a.traits.totalMass - b.traits.totalMass : a.length - b.length))
  return dir === 'asc' ? sorted : sorted.reverse()
}
