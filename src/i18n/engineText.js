// Words for what the scheduling engine reports. The engine returns codes and
// facts (params); this turns them into sentences in the current language.
import { t, fmtNumber } from '.'
import { fmtDayShort, fmtHours, timeRange } from '../lib/dates'

const has = (key) => t(key) !== key

/** One rule problem in a week, e.g. "Maya gets only 9h of rest between…". */
export function violationText(v) {
  const p = v?.params
  let key = `violation.${v?.code}`
  if (v?.code === 'time_off') key += (p?.start ? '_part' : '') + (p?.pending ? '_pending' : '')
  if (!p || !has(key)) return v?.message || ''
  const minutes = p.minutes ?? p.gapMinutes ?? p.longestRestMinutes
  const limit = p.limit ?? p.required
  return t(key, {
    ...p,
    date: p.date ? fmtDayShort(String(p.date)) : '',
    date2: p.date2 ? fmtDayShort(String(p.date2)) : '',
    time: p.start && p.end ? timeRange(String(p.start), String(p.end)) : '',
    hours: minutes != null ? fmtHours(Number(minutes) / 60) : '',
    limit: limit != null ? fmtNumber(Number(limit)) : '',
  })
}

/** Short reason someone can't take a shift, for the assign list. */
export function reasonText(problem) {
  const key = `reason.${problem?.code}`
  return has(key) ? t(key) : (problem?.message || t('reason.other'))
}

const LIMIT_FOR = { min_rest: 'minRestHours', max_daily_hours: 'maxDailyHours', max_weekly_hours: 'maxWeeklyHours', weekly_rest: 'weeklyRestHours' }

/**
 * Why an open shift stayed empty, from a generator report entry.
 * Older reports have only an English summary; show its detail part then.
 */
export function unfilledText(entry) {
  const b = entry?.breakdown
  if (!b) return entry?.summary?.split(': ').slice(1).join(': ') || ''
  const parts = [
    ...Object.entries(b.counts || {}).filter(([, n]) => n > 0).map(([code, count]) => t(`why.${code}`, { count })),
    ...(b.blocked || []).map(({ name, code }) => {
      const lim = b.limits?.[LIMIT_FOR[code]]
      // unavailable / time_off / missing_role count people above; about one person they need their own words.
      return t(has(`why.${code}Person`) ? `why.${code}Person` : `why.${code}`, { name, limit: lim != null ? fmtNumber(lim) : '' })
    }),
  ]
  const text = parts.length ? parts.join('; ') : t('why.nobody')
  return text.charAt(0).toUpperCase() + text.slice(1) + '.'
}
