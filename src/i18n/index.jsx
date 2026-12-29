// Translations. Small on purpose: one dictionary per language, plain keys,
// {placeholders} and plural forms. No library needed at this size.
//
//   import { t } from '../i18n'
//   t('schedule.publish')                    → "Publish"
//   t('my.shifts', { count: 3 })             → "3 shifts"
//   t('login.sent', { email: <b>{e}</b> })   → an array React can render
//
// Changing language remounts the app (see I18nProvider), so plain t() calls
// and the date helpers pick up the new language without hooks.
import { createContext, Fragment, isValidElement, useCallback, useContext, useState } from 'react'
import en from './en'
import frCA from './fr-CA'

export const LOCALES = [
  { code: 'en', label: 'English', intl: 'en-GB' },
  { code: 'fr-CA', label: 'Français', intl: 'fr-CA' },
]
const DICTS = { en, 'fr-CA': frCA }
const STORAGE_KEY = 'shiftsync.lang'

export function detectLocale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (DICTS[saved]) return saved
  } catch { /* private mode */ }
  const langs = typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : []
  return langs.some(l => /^fr\b/i.test(l || '')) ? 'fr-CA' : 'en'
}

let current = detectLocale()
let rules = new Intl.PluralRules(current)

/** The language in use: 'en' | 'fr-CA'. */
export const getLocale = () => current
/** The BCP 47 tag for Intl date and number formatting. */
export const intlLocale = () => LOCALES.find(l => l.code === current).intl

function applyLocale(code) {
  current = code
  rules = new Intl.PluralRules(code)
  if (typeof document !== 'undefined') document.documentElement.lang = code
}
applyLocale(current)

export function t(key, vars) {
  let msg = DICTS[current][key] ?? en[key]
  if (msg == null) {
    if (import.meta.env?.DEV) console.warn(`[i18n] missing key: ${key}`)
    return key
  }
  if (Array.isArray(msg)) return msg
  if (typeof msg === 'object') msg = msg[rules.select(Number(vars?.count ?? 0))] ?? msg.other
  return vars ? interpolate(msg, vars) : msg
}

function interpolate(msg, vars) {
  const parts = msg.split(/\{(\w+)\}/g) // odd indexes are placeholder names
  const rich = parts.some((p, i) => i % 2 && isValidElement(vars[p]))
  if (!rich) {
    let out = ''
    parts.forEach((p, i) => {
      const piece = i % 2 ? String(vars[p] ?? `{${p}}`) : p
      // "déc." at the end of a sentence: don't print two full stops.
      out += out.endsWith('.') && piece.startsWith('.') && !out.endsWith('..') ? piece.slice(1) : piece
    })
    return out
  }
  return parts.map((p, i) => (i % 2 ? <Fragment key={i}>{vars[p]}</Fragment> : p))
}

/** Numbers in the current language: 12.5 → "12.5" or "12,5". */
export const fmtNumber = (n, opts) => new Intl.NumberFormat(intlLocale(), opts).format(n)
/** ["Alice", "Théo", "Léo"] → "Alice, Théo and Léo" or "Alice, Théo et Léo". */
export const fmtList = items => new Intl.ListFormat(intlLocale(), { type: 'conjunction' }).format(items)
/** Money without cents: "$1,234" or "1 234 $". */
export function fmtMoney(amount, currency) {
  try { return new Intl.NumberFormat(intlLocale(), { style: 'currency', currency: currency || 'EUR', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(amount) }
  catch { return fmtNumber(Math.round(amount)) }
}

const Ctx = createContext({ locale: current, setLocale: () => {} })
export const useI18n = () => useContext(Ctx)

export function I18nProvider({ children }) {
  const [locale, setState] = useState(current)
  const setLocale = useCallback(code => {
    if (!DICTS[code]) return
    try { localStorage.setItem(STORAGE_KEY, code) } catch { /* private mode */ }
    applyLocale(code)
    setState(code)
  }, [])
  // key={locale}: remount so every t() call re-runs in the new language.
  return <Ctx.Provider value={{ locale, setLocale }}><Fragment key={locale}>{children}</Fragment></Ctx.Provider>
}

export { DICTS }
