// Shift swaps: helpers shared by the swaps screen, the schedule and My shifts.
// Rows come from the list_shift_swaps() database function:
// { id, schedule_id, from_user, to_user, date, start_time, end_time, note, status,
//   role_id, break_minutes, live, created_at, updated_at }.
// status: open (waiting for a colleague) → taken (waiting for a manager) →
// approved | declined, or cancelled by the person who offered it.
// live = the shift is still there and published, so the offer can go ahead.
import { checkWeek } from './engineAdapter'
import { hhmm, spanMinutes, todayISO } from './dates'
import { t } from '../i18n'

/** Is this offer about this shift? Matched by who and when: rebuilding a week gives every shift a new id. */
export const isFor = (swap, shift) => swap.from_user === shift.user_id && swap.date === shift.date
  && hhmm(swap.start_time) === hhmm(shift.start_time) && hhmm(swap.end_time) === hhmm(shift.end_time)

const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/** Has the shift begun? Works for shifts and offers. */
export function hasStarted(s, today = todayISO(), now = nowHHMM()) {
  return s.date < today || (s.date === today && hhmm(s.start_time) <= now)
}

/** The offer still in play for one of your shifts, or null. */
export const offerFor = (swaps, shift) => (swaps || []).find(w => w.live && isFor(w, shift)) || null

/**
 * Sort offers for the screen.
 *  waiting: a colleague said yes, a manager has to answer (managers only)
 *  offers:  someone else's shift you could take
 *  mine:    your own offers, and shifts you said yes to
 *  past:    what was decided, newest first
 */
export function groupSwaps(swaps, me, isManager, today, now) {
  const live = (swaps || []).filter(w => w.live)
  const waiting = isManager ? live.filter(w => w.status === 'taken') : []
  return {
    waiting,
    offers: live.filter(w => w.status === 'open' && w.from_user !== me && !hasStarted(w, today, now)),
    mine: live.filter(w => (w.from_user === me || w.to_user === me) && !waiting.includes(w) && (w.status === 'taken' || !hasStarted(w, today, now))),
    past: (swaps || []).filter(w => w.status === 'approved' || w.status === 'declined')
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')),
  }
}

const same = v => `${v.code}|${v.memberId}|${v.message}`
/** Rule problems that are in `after` but not in `before`. Breaks are planned per shift, so they don't count. */
function newProblems(ctx, before, after) {
  const known = new Set(checkWeek(ctx, before).map(same))
  return checkWeek(ctx, after).filter(v => v.code !== 'break_required' && !known.has(same(v)))
}
const asShift = (swap, userId) => ({ id: `swap-${swap.id}`, user_id: userId, date: swap.date, start_time: swap.start_time, end_time: swap.end_time, role_id: swap.role_id, break_minutes: swap.break_minutes || 0 })

/**
 * What stands in the way of you taking this shift. Uses only your own shifts,
 * time off and availability: colleagues' data and the manager's team rules
 * aren't yours to see, so those are checked when the manager answers.
 * blocked: a problem that stops you, or null. unsure: you said you can't work then.
 */
export function canTake(ctx, shifts, swap, me) {
  const mine = (shifts || []).filter(s => s.user_id === me)
  const problems = newProblems({ ...ctx, rules: [] }, mine, [...mine, asShift(swap, me)]).filter(v => v.memberId === me)
  const toldUs = [...(ctx.weekRows || []), ...(ctx.defaults || [])].some(r => r.user_id === me)
  return { blocked: problems.find(v => v.code !== 'unavailable') || null, unsure: toldUs && problems.some(v => v.code === 'unavailable') }
}

/** Why you can't take it, to finish the sentence "You can't take this one: …". */
export function whyNot(problem) {
  const key = `swaps.why.${problem.code}`, text = t(key)
  return text === key ? t('swaps.why.other') : text
}

/** What the rule checker says about the whole week if the swap goes ahead (managers). */
export function swapProblems(ctx, shifts, swap) {
  const after = shifts.map(s => (isFor(swap, s) ? { ...s, user_id: swap.to_user } : s))
  // Having one shift less can't be a problem for the person giving it away, unless they must be there.
  return newProblems(ctx, shifts, after).filter(v => v.memberId !== swap.from_user || v.code === 'required_on_shift')
}

/** Hours a person works in the week if they get this shift. */
export function hoursWith(shifts, swap, userId) {
  const worked = s => (spanMinutes(s.start_time, s.end_time) - (s.break_minutes || 0)) / 60
  return shifts.filter(s => s.user_id === userId).reduce((a, s) => a + worked(s), 0) + worked(swap)
}

const CODES = ['swap_gone', 'shift_changed', 'shift_started', 'trial_shift', 'already_offered', 'already_working', 'taker_left']
/** The database answers with a short code; say it in words. */
export function swapErrorText(message) {
  const code = CODES.find(c => (message || '').includes(c))
  return code ? t(`swaps.err.${code}`) : message
}

// The number on the Swaps tab for staff: offers added since they last looked.
const seenKey = userId => `shiftsync.swapsSeen.${userId}`
export function markSeen(userId, offers) {
  const last = offers.reduce((a, w) => (w.created_at > a ? w.created_at : a), '')
  try { if (last) localStorage.setItem(seenKey(userId), last) } catch { /* private mode */ }
}
export function countNew(userId, offers) {
  let seen = ''
  try { seen = localStorage.getItem(seenKey(userId)) || '' } catch { /* private mode */ }
  return offers.filter(w => w.created_at > seen).length
}
