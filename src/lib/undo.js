// "Undo" for changes that replace a whole week.

const key = s => [s.user_id || '', s.date, s.start_time, s.end_time, s.kind || 'regular', s.break_minutes || 0, s.role_id || '', !!s.locked].join('|')

/**
 * Do two lists of shifts (save_schedule rows) describe the same week? Order doesn't matter.
 * Undo uses it to check that nobody has edited the week in the meantime: single-shift
 * edits don't change the schedule's version number.
 */
export function sameWeek(a, b) {
  if (a.length !== b.length) return false
  const other = b.map(key).sort()
  return a.map(key).sort().every((k, i) => k === other[i])
}
