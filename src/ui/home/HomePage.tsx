import { GAME_PATH } from '@/app/routes'
import { useT } from '@/i18n'
import './HomePage.css'

/** The site's home page, where Quit leads: the game's name and a way back in. Placeholder for now. */
export const HomePage = () => {
  const t = useT()
  return (
    <main className="home">
      <h1>{t('welcome.title')}</h1>
      <a className="home__play" href={GAME_PATH}>
        {t('home.play')}
      </a>
      <p className="home__wip">{t('home.wip')}</p>
    </main>
  )
}
