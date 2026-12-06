import { LOCALES, t, useI18n } from '../i18n'
import { Segmented } from './kit'

/** English / Français toggle. Each language is named in its own language. */
export default function LanguageSwitch() {
  const { locale, setLocale } = useI18n()
  return <Segmented label={t('lang.label')} value={locale} onChange={setLocale} options={LOCALES.map(l => [l.code, l.label])} />
}

/** Menu entry that switches to the other language, for account menus. */
export function languageMenuItem(locale, setLocale) {
  const other = LOCALES.find(l => l.code !== locale)
  return { label: other.label, icon: 'globe', onClick: () => setLocale(other.code) }
}
