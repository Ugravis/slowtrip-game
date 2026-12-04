import { useT } from '@/i18n'
import './Credits.css'

const SITE = 'https://ulysse.host'
const REPO = 'https://github.com/Ugravis/slowtrip-game'

/** Author and repository links with the version, at the bottom of the debug column. */
export const Credits = () => {
  const t = useT()
  return (
    <footer className="credits">
      <a href={SITE} target="_blank" rel="noreferrer">
        Ulysse Pennetier
      </a>
      <span>
        <a href={REPO} target="_blank" rel="noreferrer" title={t('credits.github')}>
          Github
        </a>
        {' · '}
        {__APP_VERSION__}
      </span>
    </footer>
  )
}
