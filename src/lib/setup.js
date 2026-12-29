// The shifts step of the setup wizard: suggest a typical day from the opening
// hours, with its own version for weekends when those are different or busier.
import { toMins } from './dates'

export const isClosed = h => h.open_time.slice(0, 5) === h.close_time.slice(0, 5)
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const round15 = m => Math.round(m / 15) * 15
const at = h => `${h.open_time.slice(0, 5)}-${h.close_time.slice(0, 5)}`

/** Open days as weekday numbers (0 = Monday), split into the working week and the weekend. */
export function openDays(hours) {
  const open = hours.map((h, i) => (isClosed(h) ? null : i)).filter(i => i != null)
  return { week: open.filter(i => i < 5), weekend: open.filter(i => i >= 5) }
}

/** Two overlapping shifts that cover one open day, or a single one if the day is short. names: { day, opening, closing } */
export function suggestShifts(day, names, people = 1) {
  if (!day) return []
  const o = toMins(day.open_time)
  let c = toMins(day.close_time)
  if (c <= o) c += 1440 // closes after midnight
  const mid = round15((o + c) / 2)
  const shift = (name, start, end) => ({ name, start: hm(start % 1440), end: hm(end % 1440), people })
  return c - o <= 6 * 60 ? [shift(names.day, o, c)] : [shift(names.opening, o, mid + 30), shift(names.closing, mid - 30, c)]
}

/** Is the business open at other times at weekends than on weekdays? */
export function weekendHoursDiffer(hours) {
  const { week, weekend } = openDays(hours)
  return week.length > 0 && weekend.length > 0 && at(hours[weekend[0]]) !== at(hours[week[0]])
}

/**
 * A starting point for weekend shifts. Same opening hours: the weekday shifts
 * with twice the people. Different hours: shifts that fit those hours.
 */
export function suggestWeekend(hours, weekShifts, names) {
  if (!weekendHoursDiffer(hours)) return weekShifts.map(s => ({ ...s, people: Math.max(1, Number(s.people) || 1) * 2 }))
  const people = Math.max(1, ...weekShifts.map(s => Number(s.people) || 1))
  return suggestShifts(hours[openDays(hours).weekend[0]], names, people)
}

/** Rows for the shift_templates table: each shift on each of its open days. weekend = null uses the same shifts every day. */
export function templateRows(hours, weekShifts, weekend) {
  const days = openDays(hours)
  const rows = (list, weekdays) => list.filter(s => s.name.trim() && s.start && s.end && s.start !== s.end).flatMap(s => {
    const n = Math.max(1, Number(s.people) || 1)
    return weekdays.map(weekday => ({ weekday, name: s.name.trim(), start_time: s.start, end_time: s.end, min_workers: n, target_workers: n }))
  })
  return weekend ? [...rows(weekShifts, days.week), ...rows(weekend, days.weekend)] : rows(weekShifts, [...days.week, ...days.weekend])
}
