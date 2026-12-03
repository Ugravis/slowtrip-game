import { useControls } from 'leva'
import { useEffect } from 'react'
import { LANGS, useLangStore, type Lang } from '@/i18n'
import { segmented } from '../plugins/segmented'
import { onEdit } from './levaUtils'

const label = (lang: Lang): string => lang.toUpperCase()

/** UI language, first row of the panel. */
export const useLanguageControls = (): void => {
  const [, set] = useControls(() => ({
    language: segmented({
      selected: label(useLangStore.getState().lang),
      options: LANGS.map(label),
      onChange: onEdit<string>((value) => useLangStore.getState().setLang(value.toLowerCase() as Lang)),
    }),
  }))

  // The welcome popup switches the language too: keep the segment in step.
  useEffect(
    () =>
      useLangStore.subscribe((s, prev) => {
        if (s.lang !== prev.lang) set({ language: label(s.lang) })
      }),
    [set],
  )
}
