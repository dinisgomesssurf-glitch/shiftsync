// What changed in a week, person by person. No imports on purpose: this file is
// shared by the app (src/lib/rota.js re-exports it) and the edge function next
// to it, so the screen and the email always agree on what counts as a change.

export type ShiftLike = { user_id?: string | null; date: string; start_time: string; end_time: string }
export type Change = {
  type: 'added' | 'moved' | 'removed'
  date: string
  start: string
  end: string
  /** Only for 'moved': the times it had before. */
  was?: { start: string; end: string }
}

const hm = (v: string) => (v || '').slice(0, 5)

/**
 * Compares the shifts people were last told about with the shifts as they are now.
 * Shift ids are ignored: building a week again gives every shift a new id.
 * Days before `today` don't count, there is no point telling anyone about them.
 * Same person, same day, other times = one 'moved' change instead of two.
 */
export function shiftChanges(before: ShiftLike[], after: ShiftLike[], today = ''): { userId: string; changes: Change[] }[] {
  type Side = { start: string; end: string }
  const days = new Map<string, { userId: string; date: string; old: Side[]; now: Side[] }>()
  const put = (list: ShiftLike[], side: 'old' | 'now') => {
    for (const s of list || []) {
      if (!s.user_id || s.date < today) continue
      const key = `${s.user_id}|${s.date}`
      if (!days.has(key)) days.set(key, { userId: s.user_id, date: s.date, old: [], now: [] })
      days.get(key)![side].push({ start: hm(s.start_time), end: hm(s.end_time) })
    }
  }
  put(before, 'old')
  put(after, 'now')

  const byStart = (a: Side, b: Side) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)
  const people = new Map<string, Change[]>()
  for (const { userId, date, old, now } of days.values()) {
    const left = [...now]
    const gone = old.filter(o => {
      const i = left.findIndex(n => n.start === o.start && n.end === o.end)
      if (i >= 0) left.splice(i, 1)
      return i < 0
    }).sort(byStart)
    left.sort(byStart)
    const changes: Change[] = []
    for (let i = 0; i < Math.max(gone.length, left.length); i++) {
      if (gone[i] && left[i]) changes.push({ type: 'moved', date, ...left[i], was: gone[i] })
      else if (left[i]) changes.push({ type: 'added', date, ...left[i] })
      else changes.push({ type: 'removed', date, ...gone[i] })
    }
    if (changes.length) people.set(userId, [...(people.get(userId) || []), ...changes])
  }
  return [...people].map(([userId, changes]) => ({
    userId, changes: changes.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)),
  }))
}
