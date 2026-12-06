// Time-off requests: small helpers shared by the time-off screen, the schedule
// and the staff week view. Rows come straight from the `time_off` table:
// { id, user_id, start_date, end_date, reason, status, decided_by, decided_at, created_at }.
import { addDaysISO, parseISO } from './dates'
import { intlLocale } from '../i18n'

/** Does the request cover this date? (Both ends count.) */
export const covers = (t, date) => date >= t.start_date && date <= t.end_date

/** Does the request touch any day between from and to (inclusive)? */
export const overlapsRange = (t, from, to) => t.start_date <= to && t.end_date >= from

/** Number of calendar days a request covers. */
export function dayCount(t) {
  return Math.round((parseISO(t.end_date) - parseISO(t.start_date)) / 86400000) + 1
}

/** "Sat 12 Dec" or "Mon 7 – Wed 9 Dec" or "Mon 28 Dec – Fri 1 Jan". */
export function fmtRange(t) {
  const a = parseISO(t.start_date), b = parseISO(t.end_date)
  const day = d => d.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric' })
  const full = d => d.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
  if (t.start_date === t.end_date) return full(a)
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${day(a)} – ${full(b)}`
  return `${full(a)} – ${full(b)}`
}

/**
 * Time off that matters for one person on one day, for the schedule grid.
 * Approved beats pending; rejected never shows.
 * Returns 'approved' | 'pending' | null.
 */
export function timeOffOn(timeOff, memberId, date) {
  let found = null
  for (const t of timeOff || []) {
    if (t.user_id !== memberId || !covers(t, date)) continue
    if (t.status === 'approved') return 'approved'
    if (t.status === 'pending') found = 'pending'
  }
  return found
}

/** A person's own requests that clash with a new one (rejected ones don't count). */
export function clashes(timeOff, userId, start, end) {
  return (timeOff || []).filter(t => t.user_id === userId && t.status !== 'rejected' && overlapsRange(t, start, end))
}

/** Shifts a person already has inside the request's dates. */
export function shiftsDuring(shifts, t) {
  return (shifts || []).filter(s => s.user_id === t.user_id && covers(t, s.date))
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
