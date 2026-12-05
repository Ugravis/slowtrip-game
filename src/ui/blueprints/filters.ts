import type { TrailerTraits, VehicleTraits } from '@/game/blueprint'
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
  /** The kind of item the group's pills look at. */
  scope: ItemKind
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

const axleOptions = (traits: Traits[], kind: ItemKind): FilterOption[] =>
  [...new Set(traits.filter((t) => t.kind === kind).map((t) => t.axleCount))]
    .sort((a, b) => a - b)
    .map((n) => ({ id: String(n), label: n === 1 ? 'bp.axles.one' : 'bp.axles', params: { n }, test: (t) => t.kind === kind && t.axleCount === n }))

/**
 * Pill groups, built from the fleet: an option only shows when some item has it, a group when it offers
 * a choice. Cumulative, the selected pills of a group add up (any of them) and the groups narrow down.
 */
export const buildFilterGroups = (traits: Traits[]): FilterGroup[] => {
  const groups: FilterGroup[] = [
    {
      id: 'category',
      label: 'bp.filter.category',
      scope: 'vehicle',
      options: (['car', 'offroad', 'van', 'truck'] as const).map((c) => ({ id: c, label: `bp.category.${c}`, test: onVehicle((t) => t.category === c) })),
    },
    {
      id: 'suspension',
      label: 'bp.filter.suspension',
      scope: 'vehicle',
      options: (['independent', 'solidAxle', 'tracksCoil', 'tracksTorsion', 'tracksBogie', 'tracksBogieTorsion', 'tracksRigid'] as const).map((s) => ({ id: s, label: `bp.suspension.${s}`, test: onVehicle((t) => t.suspension === s) })),
    },
    {
      id: 'drive',
      label: 'bp.filter.drive',
      scope: 'vehicle',
      options: [
        { id: '2wd', label: 'bp.drive.2wd', test: onVehicle((t) => !t.allWheelDrive) },
        { id: 'awd', label: 'bp.drive.awd', test: onVehicle((t) => t.allWheelDrive) },
        { id: 'diffLock', label: 'bp.drive.diffLock', test: onVehicle((t) => t.diffLock) },
        { id: 'lowRange', label: 'bp.drive.lowRange', test: onVehicle((t) => t.lowRange) },
        { id: 'unibody', label: 'bp.construction.unibody', test: onVehicle((t) => t.construction === 'unibody') },
        { id: 'ladder', label: 'bp.construction.ladder', test: onVehicle((t) => t.construction === 'ladder') },
      ],
    },
    { id: 'axles', label: 'bp.filter.axles', scope: 'vehicle', options: axleOptions(traits, 'vehicle') },
    {
      id: 'equipment',
      label: 'bp.filter.equipment',
      scope: 'vehicle',
      options: [
        { id: 'winch', label: 'bp.equip.winch', test: onVehicle((t) => t.winches > 0) },
        { id: 'hitch', label: 'bp.equip.hitch', test: onVehicle((t) => t.hitch !== null && !isFifth(t)) },
        { id: 'fifth', label: 'bp.equip.fifth', test: onVehicle(isFifth) },
        { id: 'gooseneck', label: 'trailer.hitch.gooseneck', test: onVehicle((t) => t.gooseneck) },
        { id: 'cargo', label: 'bp.equip.cargo', test: onVehicle((t) => t.cargo) },
        { id: 'fitout', label: 'bp.equip.fitout', test: onVehicle((t) => t.fitout) },
        { id: 'rearSteer', label: 'bp.equip.rearSteer', test: onVehicle((t) => t.rearSteer) },
      ],
    },
    {
      id: 'use',
      label: 'bp.filter.use',
      scope: 'trailer',
      options: [
        ...(['goods', 'vehicles', 'liquid'] as const).map((u) => ({ id: u, label: `bp.use.${u}` as const, test: onTrailer((t) => t.use === u) })),
        // Lived in: a room fitted out, whatever it carries.
        { id: 'fitout', label: 'bp.equip.fitout', test: onTrailer((t) => t.fitout) },
      ],
    },
    {
      id: 'coupler',
      label: 'bp.filter.coupler',
      scope: 'trailer',
      options: (['ball', 'hook', 'fifthLow', 'fifthHigh', 'gooseneck'] as const).map((c) => ({ id: c, label: `trailer.hitch.${c}`, test: onTrailer((t) => t.coupler === c) })),
    },
    { id: 'trailerAxles', label: 'bp.filter.axles', scope: 'trailer', options: axleOptions(traits, 'trailer') },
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

/** A pill picked in a group of the other kind hides the item. */
export const matches = (groups: FilterGroup[], selection: Selection, kind: KindFilter, t: Traits): boolean =>
  (kind === 'all' || t.kind === kind) &&
  groups.every((g) => {
    const picked = selection[g.id] ?? []
    return picked.length === 0 || g.options.some((o) => picked.includes(o.id) && o.test(t))
  })

export type SortKey = 'fleet' | 'mass' | 'length'
export type SortDir = 'asc' | 'desc'

/** `list` comes in fleet order (vehicles, lightest first, then trailers). */
export const sortItems = <T extends { traits: Traits; length: number }>(list: T[], key: SortKey, dir: SortDir): T[] => {
  const sorted = key === 'fleet' ? [...list] : [...list].sort((a, b) => (key === 'mass' ? a.traits.totalMass - b.traits.totalMass : a.length - b.length))
  return dir === 'asc' ? sorted : sorted.reverse()
}
