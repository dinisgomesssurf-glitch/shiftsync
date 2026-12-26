// Small helpers for showing a rota: shift names, hours that need a look,
// a person's next shift, and what changed since people were last told.
import { addDaysISO, hhmm, parseISO, spanMinutes, todayISO, toMins } from './dates'

export { shiftChanges } from '../../supabase/functions/notify-schedule-changes/changes'

const weekdayOf = date => (parseISO(date).getDay() + 6) % 7

/** "Opening" for a shift with exactly the times of a usual shift that day, else null. */
export function shiftName(templates, shift) {
  const day = weekdayOf(shift.date), start = hhmm(shift.start_time), end = hhmm(shift.end_time)
  const same = (templates || []).filter(x => x.weekday === day && hhmm(x.start_time) === start && hhmm(x.end_time) === end)
  return (same.find(x => (x.role_id || null) === (shift.role_id || null)) || same[0])?.name || null
}

export const paidHours = s => (spanMinutes(s.start_time, s.end_time) - (s.break_minutes || 0)) / 60
export const hoursOf = (shifts, userId) => shifts.filter(s => s.user_id === userId).reduce((a, s) => a + paidHours(s), 0)

/**
 * Do someone's hours need a look before publishing?
 *   { kind: 'max', by }    over the most they may work
 *   { kind: 'over', by }   well over the hours they'd like
 *   { kind: 'under', by }  well under their fair share
 * or null. The fair share comes from the last build and already allows for how
 * much each person can work. Without one, the hours they'd like are used.
 */
export function hoursCheck(hours, { target_hours, max_hours }, fairShare) {
  const target = target_hours != null ? Number(target_hours) : 0
  const max = max_hours != null ? Number(max_hours) : null
  if (max != null && hours > max + 0.05) return { kind: 'max', by: hours - max }
  if (!target) return null
  if (hours - target > Math.max(1, target * 0.1)) return { kind: 'over', by: hours - target }
  const share = fairShare != null ? Math.min(fairShare, target) : target
  if (share - hours >= Math.max(4, share * 0.25)) return { kind: 'under', by: share - hours }
  return null
}

const at = (date, time) => { const d = parseISO(date); d.setMinutes(toMins(time)); return d }
export function shiftTimes(s) {
  const start = at(s.date, s.start_time)
  return { start, end: new Date(start.getTime() + spanMinutes(s.start_time, s.end_time) * 60000) }
}

/** The shift someone is on, or their next one: { shift, now } or null. */
export function nextShift(shifts, now = new Date()) {
  const list = shifts.map(shift => ({ shift, ...shiftTimes(shift) })).filter(x => x.end > now).sort((a, b) => a.start - b.start)
  return list.length ? { shift: list[0].shift, now: list[0].start <= now } : null
}

/**
 * The week "My shifts" opens on. On Sunday evening, once the day's work is done,
 * people want to see next week, if it's out.
 */
export function openingWeek({ thisWeek, nextPublished, myShifts, now = new Date() }) {
  const evening = now.getDay() === 0 && now.getHours() >= 17
  return evening && nextPublished && !nextShift(myShifts, now) ? addDaysISO(thisWeek, 7) : thisWeek
}

/** People on the same shift at the same time. */
export function workingWith(shift, shifts) {
  const { start, end } = shiftTimes(shift)
  return shifts.filter(o => {
    if (!o.user_id || o.user_id === shift.user_id) return false
    const t = shiftTimes(o)
    return t.start < end && start < t.end
  })
}

/**
 * One day of the rota as shifts with the people on them, for the phone view.
 * Shifts with the same times are one group; open places sit in the same group.
 */
export function dayGroups({ date, shifts, open = [], templates }) {
  const groups = new Map()
  const group = (start, end) => {
    const key = `${start}-${end}`
    if (!groups.has(key)) groups.set(key, { key, start, end, names: new Set(), shifts: [], open: [] })
    return groups.get(key)
  }
  for (const s of shifts) if (s.user_id && s.date === date) {
    const g = group(hhmm(s.start_time), hhmm(s.end_time))
    g.shifts.push(s)
    const name = shiftName(templates, s)
    if (name) g.names.add(name)
  }
  for (const o of open) if (o.date === date) {
    const g = group(o.start, o.end)
    g.open.push(o)
    if (o.name) g.names.add(o.name)
  }
  return [...groups.values()].map(g => ({ ...g, name: [...g.names].join(' / ') || null }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
}

/** The day to open first: today if it's in this week, else Monday. 0 = Monday. */
export function firstDay(weekStart, today = todayISO()) {
  return today >= weekStart && today <= addDaysISO(weekStart, 6) ? weekdayOf(today) : 0
}
