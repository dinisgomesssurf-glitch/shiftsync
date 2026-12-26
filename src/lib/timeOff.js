// Time-off requests: small helpers shared by the time-off screen, the schedule
// and the staff week view. Rows come straight from the `time_off` table:
// { id, user_id, start_date, end_date, start_time, end_time, reason, status, decided_by, decided_at, created_at }.
// start_time and end_time are only set for a request about part of one day.
import { addDaysISO, parseISO, spanMinutes, timeRange, toMins } from './dates'
import { intlLocale } from '../i18n'

/** Is it only for some hours of one day? */
export const isPartDay = t => !!t.start_time

/** Does the request cover this date? (Both ends count.) */
export const covers = (t, date) => date >= t.start_date && date <= t.end_date

/** Does the request touch any day between from and to (inclusive)? */
export const overlapsRange = (t, from, to) => t.start_date <= to && t.end_date >= from

/** Number of calendar days a request covers. */
export function dayCount(t) {
  return Math.round((parseISO(t.end_date) - parseISO(t.start_date)) / 86400000) + 1
}

/** "Sat 12 Dec" or "Sat 12 Dec, 9–12" or "Mon 7 – Wed 9 Dec" or "Mon 28 Dec – Fri 1 Jan". */
export function fmtRange(t) {
  const a = parseISO(t.start_date), b = parseISO(t.end_date)
  const day = d => d.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric' })
  const full = d => d.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
  if (isPartDay(t)) return `${full(a)}, ${timeRange(t.start_time, t.end_time)}`
  if (t.start_date === t.end_date) return full(a)
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${day(a)} – ${full(b)}`
  return `${full(a)} – ${full(b)}`
}

/**
 * Whole-day time off for one person on one day, for the schedule grid.
 * Approved beats pending; rejected never shows.
 * Returns 'approved' | 'pending' | null.
 */
export function timeOffOn(timeOff, memberId, date) {
  let found = null
  for (const t of timeOff || []) {
    if (t.user_id !== memberId || isPartDay(t) || !covers(t, date)) continue
    if (t.status === 'approved') return 'approved'
    if (t.status === 'pending') found = 'pending'
  }
  return found
}

/** Requests for part of this day, earliest first (not the declined ones): [{ status, start_time, end_time }]. */
export function partDaysOff(timeOff, memberId, date) {
  return (timeOff || []).filter(t => t.user_id === memberId && isPartDay(t) && t.start_date === date && t.status !== 'rejected')
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
}

/** A person's own requests that clash with a new one (rejected ones don't count). times = [start, end] when it's for part of a day. */
export function clashes(timeOff, userId, start, end, times) {
  return (timeOff || []).filter(t => t.user_id === userId && t.status !== 'rejected' && overlapsRange(t, start, end)
    && !(times && isPartDay(t) && (times[1] <= t.start_time || t.end_time <= times[0])))
}

/** Shifts a person already has during the request. */
export function shiftsDuring(shifts, t) {
  return (shifts || []).filter(s => {
    if (s.user_id !== t.user_id) return false
    if (!isPartDay(t)) return covers(t, s.date)
    // Minutes from the start of the day off, so a shift that began the night before counts too.
    const from = Math.round((parseISO(s.date) - parseISO(t.start_date)) / 86400000) * 1440 + toMins(s.start_time)
    return from < toMins(t.end_time) && from + spanMinutes(s.start_time, s.end_time) > toMins(t.start_time)
  })
}

/** Split requests for the screen: waiting, coming up (approved, not over) and past/declined. */
export function groupRequests(timeOff, today) {
  const sorted = [...(timeOff || [])].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.created_at?.localeCompare(b.created_at || '') || 0)
  return {
    pending: sorted.filter(t => t.status === 'pending' && t.end_date >= today),
    upcoming: sorted.filter(t => t.status === 'approved' && t.end_date >= today),
    past: sorted.filter(t => t.end_date < today || t.status === 'rejected').reverse(),
  }
}

/** Pending requests that touch the week starting on weekStart. */
export function pendingInWeek(timeOff, weekStart) {
  return (timeOff || []).filter(t => t.status === 'pending' && overlapsRange(t, weekStart, addDaysISO(weekStart, 6)))
}
