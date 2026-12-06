import { memo } from 'react'
import { partSpan, type Blueprint, type TrailerTraits, type VehicleTraits } from '@/game/blueprint'
import type { TrailerDefinition, TrailerId } from '@/game/trailer'
import type { VehicleDefinition, VehicleId } from '@/game/vehicle'
import { translate, useLangStore, useT, vehicleName, type Lang, type Translate } from '@/i18n'
import { OrthoView, type GridMode } from './OrthoView'

export type SheetItem =
  | { kind: 'vehicle'; id: VehicleId; def: VehicleDefinition; traits: VehicleTraits; blueprint: Blueprint; length: number }
  | { kind: 'trailer'; id: TrailerId; def: TrailerDefinition; traits: TrailerTraits; blueprint: Blueprint; length: number }

const m = (v: number): string => `${v.toFixed(2)} m`

/** The item's name in `lang`, as its sheet titles it. */
export const itemName = (item: SheetItem, lang: Lang): string => (item.kind === 'vehicle' ? vehicleName(lang, item.id) : translate(lang, `trailer.${item.id}`))

/** Figures and tags shared by both kinds, then each kind's own. */
const describe = (item: SheetItem, t: Translate): { rows: [string, string][]; tags: string[]; badge: string } => {
  const { spec, tuning } = item.def
  const { min, max } = item.blueprint
  const none = t('bp.spec.none')
  const common: [string, string][] = [
    [t('bp.spec.dimensions'), `${(max.z - min.z).toFixed(2)} × ${(max.x - min.x).toFixed(2)} × ${max.y.toFixed(2)} m`],
    [t(item.kind === 'vehicle' ? 'bp.spec.wheelBase' : 'bp.spec.couplerToAxles'), m(spec.wheelBase)],
    [t('bp.spec.track'), m(spec.track)],
    [t('bp.spec.wheel'), `${(spec.wheelRadius * 2).toFixed(2)} × ${spec.wheelWidth.toFixed(2)} m`],
    [t('bp.spec.clearance'), m(item.blueprint.groundClearance)],
  ]
  if (item.kind === 'trailer') {
    const s = item.def.spec
    const coupler = item.blueprint.parts.find((p) => p.layer === 'coupler')
    const payload = s.carrier ? `${s.carrier.capacity} kg` : s.cargo ? `${s.cargo.maxMass} kg · ${s.cargo.maxVolume} m³` : none
    return {
      badge: t(item.traits.axleCount === 1 ? 'bp.axles.one' : 'bp.axles', { n: item.traits.axleCount }),
      tags: [t(`bp.use.${item.traits.use}`), t(`trailer.hitch.${s.coupler.kind}`)],
      rows: [
        ...common,
        [t('bp.spec.mass'), `${s.mass} kg${s.liquid ? ` (${t('bp.spec.liquid', { kg: s.liquid })})` : ''}`],
        [t('bp.spec.cargo'), payload],
        [t('bp.spec.coupler'), t(`trailer.hitch.${s.coupler.kind}`)],
        [t('bp.spec.couplerHeight'), coupler ? m(partSpan(coupler, 'y')[0]) : none],
      ],
    }
  }
  const s = item.def.spec
  const tr = item.traits
  const g = s.gearbox
  const hydro = s.kind === 'tracked' && s.transmission.kind === 'hydrostatic'
  const unsprung = s.kind === 'solidAxle' ? s.axles.length * s.axleMass : 0
  return {
    badge: tr.formula,
    tags: [
      t(`bp.category.${tr.category}`),
      t(`bp.suspension.${tr.suspension}`),
      t(`bp.construction.${tr.construction}`),
      ...(tr.allWheelDrive ? [t('bp.drive.awd')] : []),
      ...(tr.diffLock ? [t('bp.drive.diffLock')] : []),
      ...(tr.rearSteer ? [t('bp.equip.rearSteer')] : []),
    ],
    rows: [
      ...common,
      [t('bp.spec.mass'), `${Math.round(tr.totalMass)} kg${unsprung ? ` (${t('bp.spec.unsprung', { kg: unsprung })})` : ''}`],
      [t('bp.spec.gearbox'), `${hydro ? t('bp.spec.hydro') : t('bp.spec.gears', { n: g.ratios.length })}${g.lowRange ? ` + ${t('bp.drive.lowRange').toLowerCase()}` : ''}`],
      [t('bp.spec.rpm'), `${g.idleRpm} / ${g.peakRpm} / ${g.maxRpm} rpm`],
      // Tracks: both belts' pull (relief pressure, or 1st gear at full torque); wheels: every driven tire's.
      [t('bp.spec.force'), `${((s.kind === 'tracked' ? s.transmission.maxForce : tuning.engineForce * s.axles.length * 2) / 1000).toFixed(1)} kN`],
      [t('bp.spec.topSpeed'), `${Math.round(tuning.maxSpeed * 3.6)} km/h`],
      [t('bp.spec.fuel'), `${s.fuel.capacity} L`],
      [t('bp.spec.cargo'), s.cargo ? `${s.cargo.maxMass} kg · ${s.cargo.maxVolume} m³` : none],
      [t('bp.spec.winches'), s.winches?.length ? String(s.winches.length) : none],
      [t('bp.spec.hitch'), [s.hitch, s.gooseneck].flatMap((h) => (h ? [t(`trailer.hitch.${h.kind}`)] : [])).join(' + ') || none],
    ],
  }
}

/** One vehicle or trailer: side view over the top view (aligned), front view beside them, then its figures. */
export const BlueprintSheet = memo(function BlueprintSheet({ item, grid }: { item: SheetItem; grid: GridMode }) {
  const t = useT()
  const lang = useLangStore((s) => s.lang)
  const { spec } = item.def
  const { blueprint } = item
  const front = item.kind === 'vehicle' ? spec.axles[0]!.z : item.def.spec.coupler.mount.z
  const axleSpan: [number, number] = [front, front + spec.wheelBase]
  const { rows, tags, badge } = describe(item, t)
  const name = itemName(item, lang)

  return (
    <article className="bp-sheet" id={`${item.kind}-${item.id}`}>
      <header className="bp-sheet__head">
        <h2>
          {name} <span className="bp-formula">{badge}</span>
        </h2>
        <ul className="bp-tags">
          {tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
      </header>
      <div className="bp-sheet__body">
        <div className="bp-sheet__stack">
          <OrthoView view="side" blueprint={blueprint} wheelBase={spec.wheelBase} axleSpan={axleSpan} grid={grid} title={t('bp.view.side')} />
          <OrthoView view="top" blueprint={blueprint} wheelBase={spec.wheelBase} axleSpan={axleSpan} grid={grid} title={t('bp.view.top')} />
        </div>
        <div className="bp-sheet__stack">
          <OrthoView view="front" blueprint={blueprint} wheelBase={spec.wheelBase} axleSpan={axleSpan} grid={grid} title={t('bp.view.front')} />
          <table className="bp-specs">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </article>
  )
})
