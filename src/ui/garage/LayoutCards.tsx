import { Armchair, ArrowLeftRight, BedDouble, BedSingle, ChevronDown, CookingPot, Lightbulb, Package, Refrigerator, Shirt, ShowerHead, Sofa, Toilet, Utensils, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { layoutParts, layoutPlan, layoutsOf, type FitoutLayout } from '@/game/interior'
import { useT, type MessageKey } from '@/i18n'
import { canWear, hostModel } from '@/state/fitout'
import type { InteriorHost } from '@/state/interiorStore'

/** Margin around the room in the plan, in meters. */
const PAD = 0.12

/** The room from above, front to the right: walls, doorways, furniture by material (see `layoutPlan`). */
const PlanDrawing = ({ layout }: { layout: FitoutLayout }) => {
  const plan = useMemo(() => layoutPlan(layout.interior), [layout])
  const { room } = plan
  return (
    <svg className="garage__plan" viewBox={`${room.x - PAD} ${room.y - PAD} ${room.w + PAD * 2} ${room.h + PAD * 2}`} aria-hidden>
      <rect className="garage__plan-room" x={room.x} y={room.y} width={room.w} height={room.h} />
      {plan.rects.map((r, i) => (
        <rect key={i} className={`garage__plan-box garage__plan-box--${r.kind} ${r.raised ? 'is-raised' : ''}`} x={r.x} y={r.y} width={r.w} height={r.h} />
      ))}
      {plan.doors.map((d, i) => (
        <line key={i} className="garage__plan-door" x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} />
      ))}
    </svg>
  )
}

/** An icon per tagged part of a layout. */
const PART_ICONS: Record<string, LucideIcon> = {
  bed: BedDouble,
  convert: ArrowLeftRight,
  bunks: BedSingle,
  kitchen: CookingPot,
  wardrobe: Shirt,
  dinette: Utensils,
  bench: Armchair,
  lounge: Sofa,
  rack: Package,
  fridge: Refrigerator,
  shower: ShowerHead,
  toilet: Toilet,
  light: Lightbulb,
}

const Card = ({ host, layout, on, blocked, more, onPick, onMore }: { host: InteriorHost; layout: FitoutLayout; on: boolean; blocked: boolean; more: boolean; onPick: () => void; onMore: () => void }) => {
  const t = useT()
  const key = (suffix: string) => `fitout.${hostModel(host)}.${layout.id}.${suffix}` as MessageKey
  const parts = useMemo(() => layoutParts(layout), [layout])
  return (
    <div className={`garage__layout ${on ? 'is-on' : ''}`}>
      <button role="radio" aria-checked={on} className="garage__layout-pick" disabled={blocked} title={blocked ? t('garage.fitout.blocked') : undefined} onClick={onPick}>
        <PlanDrawing layout={layout} />
        <span className="garage__layout-name">{t(key('name'))}</span>
        <span className="garage__layout-meta">{t('garage.fitout.mass', { kg: layout.mass })}</span>
      </button>
      <button className="garage__layout-more" aria-expanded={more} onClick={onMore}>
        <span>{t('garage.fitout.contents')}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      <div className={`garage__layout-fold ${more ? 'is-open' : ''}`} inert={!more}>
        <div className="garage__layout-details">
          <p>{t(key('desc'))}</p>
          <ul>
            {parts.map((p) => {
              const Icon = PART_ICONS[p] ?? Package
              return (
                <li key={p}>
                  <Icon size={14} aria-hidden />
                  <span>{t(`fitout.part.${p}` as MessageKey)}</span>
                </li>
              )
            })}
          </ul>
          <p className="garage__layout-storage">{t('garage.fitout.storage', { kg: layout.cargo.maxMass, vol: layout.cargo.maxVolume })}</p>
        </div>
      </div>
    </div>
  )
}

/** The fit-out layouts of `host` as small cards: its plan, its name, its weight; the contents unfold. */
export const LayoutCards = ({ host, value, onPick }: { host: InteriorHost; value: string | null; onPick: (id: string) => void }) => {
  const t = useT()
  const layouts = layoutsOf(hostModel(host))
  // One description open at a time; picking a layout closes the one that was open.
  const [openId, setOpenId] = useState<string | null>(null)
  const blocked = (l: FitoutLayout) => l.id !== value && !canWear(host, l.id)
  return (
    <div className="garage__category">
      <div className="garage__layouts" role="radiogroup" aria-label={t('garage.section.fitout')}>
        {layouts.map((l) => (
          <Card
            key={l.id}
            host={host}
            layout={l}
            on={l.id === value}
            blocked={blocked(l)}
            more={openId === l.id}
            onPick={() => {
              // Already worn: pressing it again folds or unfolds its contents.
              if (l.id === value) return setOpenId(openId === l.id ? null : l.id)
              setOpenId(null)
              onPick(l.id)
            }}
            onMore={() => setOpenId(openId === l.id ? null : l.id)}
          />
        ))}
      </div>
      {layouts.some(blocked) && <p className="garage__note garage__note--warn">{t('garage.fitout.blocked')}</p>}
    </div>
  )
}
