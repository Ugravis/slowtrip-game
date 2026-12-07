import { PAINT_PATH, PARTS_PATH } from '@/app/routes'

const PAGES = [
  { id: 'parts', label: 'Parts kit', href: PARTS_PATH },
  { id: 'paint', label: 'Paint keys', href: PAINT_PATH },
] as const

/** Links between the 3D asset debug pages (`/debug/3d-assets/…`). */
export const AssetsNav = ({ at }: { at: (typeof PAGES)[number]['id'] }) => (
  <nav className="assets-nav">
    {PAGES.map((p) => (
      <a key={p.id} href={p.href} className={p.id === at ? 'on' : undefined}>
        {p.label}
      </a>
    ))}
  </nav>
)
