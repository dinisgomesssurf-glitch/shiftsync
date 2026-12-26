// Shift swaps for the demo, in memory. Follows the same steps and refusals as
// the database functions in supabase/migrations/20261227200000_shift_swaps.sql.
import { addDaysISO, todayISO, toMins, weekStartOf } from '../lib/dates'
import { hasStarted, isFor, swapErrorText } from '../lib/swaps'

const span = s => { const a = Date.parse(`${s.date}T00:00Z`) / 60000 + toMins(s.start_time); const b = a - toMins(s.start_time) + toMins(s.end_time); return [a, b <= a ? b + 1440 : b] }
const clash = (a, b) => { const [s1, e1] = span(a), [s2, e2] = span(b); return s1 < e2 && s2 < e1 }

export function demoSwaps(db, { id, wait, isAdmin }) {
  db.swaps = []
  const fail = code => Promise.reject(new Error(swapErrorText(code)))
  const published = scheduleId => db.schedules.some(s => s.id === scheduleId && s.published)
  const shiftOf = w => db.shifts.find(s => s.schedule_id === w.schedule_id && published(s.schedule_id) && isFor(w, s))
  const active = w => w.status === 'open' || w.status === 'taken'
  const touch = (w, patch) => { Object.assign(w, patch, { updated_at: new Date().toISOString() }); return wait(w) }
  const make = (s, extra = {}) => {
    const now = new Date().toISOString()
    const w = { id: id(), schedule_id: s.schedule_id, from_user: s.user_id, to_user: null, date: s.date, start_time: s.start_time, end_time: s.end_time, note: null, status: 'open', decided_by: null, created_at: now, updated_at: now, ...extra }
    db.swaps.push(w)
    return w
  }

  const api = {
    getSwaps: () => wait(db.swaps
      .filter(w => isAdmin() || w.status === 'open' || w.from_user === db.me || w.to_user === db.me)
      .map(w => { const s = active(w) ? shiftOf(w) : null; return { ...w, role_id: s?.role_id || null, break_minutes: s?.break_minutes || 0, live: !!s } })
      .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time))),
    offerShift(shiftId, note) {
      const s = db.shifts.find(x => x.id === shiftId && x.user_id === db.me && published(x.schedule_id))
      if (!s) return fail('shift_changed')
      if (s.kind === 'trial') return fail('trial_shift')
      if (hasStarted(s)) return fail('shift_started')
      if (db.swaps.some(w => active(w) && isFor(w, s))) return fail('already_offered')
      return wait(make(s, { note: note || null }))
    },
    withdrawOffer(swapId) {
      const w = db.swaps.find(x => x.id === swapId && x.from_user === db.me && active(x))
      return w ? touch(w, { status: 'cancelled' }) : fail('swap_gone')
    },
    takeShift(swapId) {
      const w = db.swaps.find(x => x.id === swapId && x.status === 'open' && x.from_user !== db.me)
      if (!w) return fail('swap_gone')
      if (!shiftOf(w)) return fail('shift_changed')
      if (hasStarted(w)) return fail('shift_started')
      if (db.shifts.some(s => s.user_id === db.me && published(s.schedule_id) && clash(s, w))) return fail('already_working')
      return touch(w, { status: 'taken', to_user: db.me })
    },
    releaseShift(swapId) {
      const w = db.swaps.find(x => x.id === swapId && x.status === 'taken' && x.to_user === db.me)
      return w ? touch(w, { status: 'open', to_user: null }) : fail('swap_gone')
    },
    decideSwap(swapId, approve) {
      const w = db.swaps.find(x => x.id === swapId && (x.status === 'taken' || (!approve && x.status === 'open')))
      if (!isAdmin() || !w) return fail('swap_gone')
      if (approve) {
        const s = shiftOf(w)
        if (!s) return fail('shift_changed')
        if (!db.members.some(m => m.id === w.to_user)) return fail('taker_left')
        s.user_id = w.to_user
        db.schedules.find(x => x.id === w.schedule_id).version++
      }
      return touch(w, { status: approve ? 'approved' : 'declined', decided_by: db.me })
    },
    notifySwap: () => wait({ sent: 0 }), // the demo has nobody to email
  }

  /**
   * Two examples when a week is published, so the whole flow can be tried from
   * two seats: one colleague's shift Zoé (the staff view) can take, and one swap
   * that already waits for Maya's (the manager's) answer.
   */
  function addExamples(scheduleId) {
    if (db.swaps.some(w => w.schedule_id === scheduleId)) return
    const dayOff = (uid, s) => !db.shifts.some(o => o.user_id === uid && Math.abs(Date.parse(o.date) - Date.parse(s.date)) < 86400000)
    const free = (uid, s) => {
      const day = (new Date(`${s.date}T00:00Z`).getUTCDay() + 6) % 7
      const week = db.weekRows.filter(r => r.user_id === uid && r.week_start === weekStartOf(s.date))
      const usual = db.defaults.filter(r => r.user_id === uid)
      const rows = week.length ? week.filter(r => r.is_available && r.day_index === day) : usual.filter(r => r.weekday === day)
      return dayOff(uid, s)
        && !db.timeOff.some(r => r.user_id === uid && r.status !== 'rejected' && s.date >= r.start_date && s.date <= r.end_date)
        && ((!week.length && !usual.length) || rows.some(r => r.start_time <= s.start_time && r.end_time >= s.end_time))
    }
    const tomorrow = addDaysISO(todayISO(), 1)
    const shifts = db.shifts.filter(s => s.schedule_id === scheduleId && s.date >= tomorrow && s.user_id && !['zoe', 'maya'].includes(s.user_id))
      .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time))
    // Zoé is a student with little free time, so settle for an afternoon she isn't working.
    const forZoe = shifts.find(s => free('zoe', s)) || shifts.find(s => dayOff('zoe', s) && s.start_time >= '12:00') || shifts.find(s => dayOff('zoe', s))
    if (forZoe) make(forZoe, { note: 'I have an exam that afternoon' })
    for (const s of shifts) {
      const taker = s !== forZoe && ['emma', 'noah', 'sara', 'leo', 'alice'].find(uid => uid !== s.user_id && free(uid, s))
      if (taker) { make(s, { status: 'taken', to_user: taker, note: 'Family dinner' }); break }
    }
  }
  return { api, addExamples }
}
