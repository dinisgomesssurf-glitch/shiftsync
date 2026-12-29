// Date and time helpers for the UI. Dates are ISO strings ("2026-11-16"),
// times are "HH:MM". Weeks start on Monday. Text follows the current language.
import { fmtNumber, getLocale, intlLocale, t } from '../i18n'

/** Short weekday names, Monday first: ['Mon', …] or ['Lun', …]. */
export const daysShort = () => t('days.short')
/** Weekday name, 0 = Monday. */
export const dayShort = i => t('days.short')[i]
export const dayLong = i => t('days.long')[i]

const pad = n => String(n).padStart(2, '0')
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

export function todayISO() { return iso(new Date()) }
/** This moment as a local date and time of day: { date: '2026-12-09', time: '14:30' }. */
export function nowLocal(d = new Date()) { return { date: iso(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` } }
/** Has something that starts on this date, at this time, already begun? */
export const hasStarted = (date, start, now = nowLocal()) => date < now.date || (date === now.date && hhmm(start) <= now.time)
export function addDaysISO(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d) }
export function weekStartOf(s = todayISO()) {
  const d = parseISO(s)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return iso(d)
}
export function isISODate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') }

export function toMins(t) { if (!t || !t.includes(':')) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const hhmm = t => (t || '').slice(0, 5)
/** Compact time for shift chips. English: "08:30" → "8:30", "14:00" → "14". French: "8h30", "14h". */
export function shortTime(time) {
  const [h, m] = hhmm(time).split(':')
  if (getLocale().startsWith('fr')) return `${Number(h)}h${m === '00' ? '' : m}`
  return m === '00' ? String(Number(h)) : `${Number(h)}:${m}`
}
/** A time on its own, for lists: "8:30", "14:00" or "8 h 30", "14 h". */
export function clockTime(time) {
  const [h, m] = hhmm(time).split(':')
  if (getLocale().startsWith('fr')) return `${Number(h)}\u00a0h${m === '00' ? '' : `\u00a0${m}`}`
  return `${Number(h)}:${m}`
}
/** Every quarter of an hour as "HH:MM". With `after`, the list starts just after that time and runs past midnight, or up to 24:00 if `sameDay`. */
export function quarterHours(after, sameDay) {
  const all = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`)
  if (sameDay) return [...all.filter(x => x > after), '24:00']
  return after ? [...all.filter(x => x > after), ...all.filter(x => x < after)] : all
}
export function timeRange(a, b) { return `${shortTime(a)}–${shortTime(b)}` }
export function spanMinutes(a, b) { let m = toMins(b) - toMins(a); if (m <= 0) m += 1440; return m }
/** 12.5 → "12.5h" or "12,5 h". */
export function fmtHours(h) { return t('hours.unit', { n: fmtNumber(Math.round(h * 10) / 10, { maximumFractionDigits: 1 }) }) }

export function fmtWeekRange(ws) {
  const a = parseISO(ws), b = parseISO(addDaysISO(ws, 6))
  const mo = d => d.toLocaleDateString(intlLocale(), { month: 'short' })
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${mo(b)}` : `${a.getDate()} ${mo(a)} – ${b.getDate()} ${mo(b)}`
}
export function weekLabel(ws) {
  const diff = Math.round((parseISO(ws) - parseISO(weekStartOf())) / (7 * 86400000))
  return diff === 0 ? t('week.this') : diff === 1 ? t('week.next') : diff === -1 ? t('week.last') : null
}
/** Which of this / next / last week, or null. */
export function weekRelative(ws) {
  const diff = Math.round((parseISO(ws) - parseISO(weekStartOf())) / (7 * 86400000))
  return diff === 0 ? 'this' : diff === 1 ? 'next' : diff === -1 ? 'last' : null
}
export function fmtDayLong(s) { return parseISO(s).toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'short' }) }
/** "Mon 7 Dec" or "lun. 7 déc." */
export function fmtDayShort(s) { return parseISO(s).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) }
/** "7 Dec" or "7 déc." */
export function fmtDayMonth(s) { return parseISO(s).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) }

export function initials(name) { return (name || '?').split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) }
const TINTS = ['#FFD9B8', '#FFE7A3', '#CFE8C2', '#C9E4F2', '#E3D2F4', '#F9CFD8', '#D8E6B5', '#F4D6B8']
export function tintFor(key) {
  let h = 0
  for (const ch of String(key || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return TINTS[h % TINTS.length]
}
/** Shift "daypart" drives the chip colour: the rota reads like a highlighted wall chart. */
export function daypart(start, end) {
  const s = toMins(start)
  if (toMins(end) <= s) return 'night'
  return s < 10 * 60 ? 'morning' : s < 12 * 60 ? 'midday' : 'evening'
}
