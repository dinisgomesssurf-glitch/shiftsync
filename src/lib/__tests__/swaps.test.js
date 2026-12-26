import { beforeEach, describe, expect, it } from 'vitest'
import { canTake, countNew, groupSwaps, hasStarted, hoursWith, markSeen, offerFor, swapErrorText, swapProblems, whyNot } from '../swaps'
import { demoSwaps } from '../../data/demoSwaps'
import { addDaysISO, todayISO, weekStartOf } from '../dates'

// Week of Mon 7 Dec 2026, a Quebec business (32 h weekly rest, breaks after 5 h).
const MON = '2026-12-07', SAT = '2026-12-12', SUN = '2026-12-13'
const member = (id, extra) => ({ id, name: id[0].toUpperCase() + id.slice(1), role: 'member', target_hours: 20, max_hours: null, senior: true, roleIds: [], ...extra })
const shift = (id, user_id, date, start_time, end_time, extra) => ({ id, schedule_id: 1, user_id, date, start_time, end_time, break_minutes: 30, role_id: null, kind: 'regular', ...extra })
const swap = (extra) => ({ id: 'w1', schedule_id: 1, from_user: 'ana', to_user: null, date: SAT, start_time: '12:00', end_time: '18:00', status: 'open', live: true, break_minutes: 30, role_id: null, created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z', ...extra })
const ctx = (extra) => ({
  org: { jurisdiction: 'CA-QC', assume_available: true, min_staff_while_open: 0 }, members: [member('ana'), member('ben'), member('cleo')],
  templates: [], weekRows: [], defaults: [], timeOff: [], rules: [], hours: [], weekStart: MON, ...extra,
})

describe('matching an offer to a shift', () => {
  it('goes by person and time, not by id, because rebuilding a week gives shifts new ids', () => {
    expect(offerFor([swap()], shift(999, 'ana', SAT, '12:00', '18:00'))?.id).toBe('w1')
    expect(offerFor([swap()], shift(999, 'ana', SAT, '12:00', '17:00'))).toBe(null)
    expect(offerFor([swap()], shift(999, 'ben', SAT, '12:00', '18:00'))).toBe(null)
    expect(offerFor([swap({ live: false })], shift(999, 'ana', SAT, '12:00', '18:00'))).toBe(null)
  })
  it('knows when a shift has begun', () => {
    expect(hasStarted(swap(), SAT, '11:59')).toBe(false)
    expect(hasStarted(swap(), SAT, '12:00')).toBe(true)
    expect(hasStarted(swap(), SUN, '00:00')).toBe(true)
  })
})

describe('sorting offers for the screen', () => {
  const all = [
    swap({ id: 'open' }), swap({ id: 'taken', status: 'taken', to_user: 'ben' }), swap({ id: 'mine', from_user: 'cleo' }),
    swap({ id: 'dead', live: false }), swap({ id: 'done', status: 'approved', to_user: 'ben', live: false }), swap({ id: 'gone', status: 'cancelled', live: false }),
  ]
  const ids = g => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map(w => w.id)]))
  it('for staff', () => {
    expect(ids(groupSwaps(all, 'cleo', false, MON, '09:00'))).toEqual({ waiting: [], offers: ['open'], mine: ['mine'], past: ['done'] })
    expect(ids(groupSwaps(all, 'ben', false, MON, '09:00'))).toEqual({ waiting: [], offers: ['open', 'mine'], mine: ['taken'], past: ['done'] })
  })
  it('for a manager, who answers the ones both people agreed on', () => {
    expect(ids(groupSwaps(all, 'boss', true, MON, '09:00'))).toEqual({ waiting: ['taken'], offers: ['open', 'mine'], mine: [], past: ['done'] })
  })
  it('once the shift has begun nobody can take it, but the manager can still settle an agreed swap', () => {
    expect(ids(groupSwaps(all, 'boss', true, SUN, '09:00'))).toEqual({ waiting: ['taken'], offers: [], mine: [], past: ['done'] })
  })
})

describe('can I take this shift?', () => {
  const check = (shifts, c) => canTake(ctx(c), shifts, swap(), 'ben')
  it('yes when nothing is in the way', () => {
    expect(check([shift(1, 'ana', SAT, '12:00', '18:00')])).toEqual({ blocked: null, unsure: false })
  })
  it('no when already working then', () => {
    expect(check([shift(2, 'ben', SAT, '08:00', '14:00')]).blocked.code).toBe('overlap')
  })
  it('no when it would pass their most hours a week', () => {
    const c = { members: [member('ana'), member('ben', { max_hours: 10 })] }
    const r = check([shift(2, 'ben', MON, '09:00', '17:00')], c)
    expect(r.blocked.code).toBe('contract_max_hours')
    expect(whyNot(r.blocked)).toMatch(/most hours a week/)
  })
  it('no on a day they asked off, also while the request waits', () => {
    expect(check([], { timeOff: [{ user_id: 'ben', start_date: SAT, end_date: SAT, status: 'pending' }] }).blocked.code).toBe('time_off')
    expect(check([], { timeOff: [{ user_id: 'ben', start_date: SAT, end_date: SAT, status: 'rejected' }] }).blocked).toBe(null)
  })
  it('only a question mark outside the times they said they can work', () => {
    expect(check([], { defaults: [{ user_id: 'ben', weekday: 0, start_time: '09:00', end_time: '17:00' }] })).toEqual({ blocked: null, unsure: true })
  })
  it('says nothing about availability to someone who never set it', () => {
    expect(check([], { org: { jurisdiction: 'CA-QC', assume_available: false } })).toEqual({ blocked: null, unsure: false })
  })
  it('never uses the manager’s team rules, which staff can’t see', () => {
    const rules = [{ kind: 'cant_work_with', member_id: 'ben', other_member_id: 'cleo' }]
    expect(check([shift(3, 'cleo', SAT, '12:00', '18:00')], { rules }).blocked).toBe(null)
  })
  it('has words for a reason it doesn’t know', () => {
    expect(whyNot({ code: 'something_new' })).toBe('it would break a rule')
  })
})

describe('what the manager is told before approving', () => {
  const taken = swap({ status: 'taken', to_user: 'ben' })
  it('nothing for a clean swap, whatever was already wrong with the week', () => {
    const shifts = [shift(1, 'ana', SAT, '12:00', '18:00'), shift(2, 'cleo', MON, '09:00', '15:00'), shift(3, 'cleo', MON, '10:00', '16:00')]
    expect(swapProblems(ctx(), shifts, taken)).toEqual([])
  })
  it('two people who shouldn’t work together, whichever way round the rule was written', () => {
    const shifts = [shift(1, 'ana', SAT, '12:00', '18:00'), shift(2, 'cleo', SAT, '12:00', '18:00')]
    for (const [a, b] of [['ben', 'cleo'], ['cleo', 'ben']])
      expect(swapProblems(ctx({ rules: [{ kind: 'cant_work_with', member_id: a, other_member_id: b }] }), shifts, taken).map(v => v.code)).toEqual(['cant_work_with'])
  })
  it('someone who must be on that shift giving it away', () => {
    const rules = [{ kind: 'required_on_shift', member_id: 'ana', params: { weekday: 5, start: '12:00', end: '18:00' } }]
    expect(swapProblems(ctx({ rules }), [shift(1, 'ana', SAT, '12:00', '18:00')], taken).map(v => v.code)).toEqual(['required_on_shift'])
  })
  it('doesn’t complain that the person giving a shift away now works less', () => {
    const c = ctx({ members: [member('ana', { max_hours: 5 }), member('ben')] })
    expect(swapProblems(c, [shift(1, 'ana', SAT, '12:00', '18:00'), shift(2, 'ana', MON, '09:00', '15:00'), shift(3, 'ana', SUN, '12:00', '18:00')], taken)).toEqual([])
  })
  it('counts the hours the person would have', () => {
    expect(hoursWith([shift(2, 'ben', MON, '09:00', '15:00'), shift(1, 'ana', SAT, '12:00', '18:00')], taken, 'ben')).toBe(11)
  })
})

it('turns database codes into words and leaves other errors alone', () => {
  expect(swapErrorText('swap_gone')).toMatch(/isn’t open any more/)
  expect(swapErrorText('Failed to fetch')).toBe('Failed to fetch')
})

it('counts only offers added since the last look', () => {
  const store = {}
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v } }
  const a = swap(), b = swap({ id: 'w2', created_at: '2026-12-09T10:00:00Z' })
  expect(countNew('ben', [a])).toBe(1)
  markSeen('ben', [a])
  expect(countNew('ben', [a, b])).toBe(1)
  markSeen('ben', [a, b])
  expect(countNew('ben', [a, b])).toBe(0)
  expect(countNew('cleo', [a, b])).toBe(2)
  delete globalThis.localStorage
})

// The demo follows the same rules as the database functions.
describe('the steps of a swap (demo)', () => {
  const nextMon = addDaysISO(weekStartOf(todayISO()), 7), day = addDaysISO(nextMon, 2)
  let db, api
  const as = who => { db.me = who; return api }
  beforeEach(() => {
    let n = 0
    db = {
      me: 'ana', members: [member('boss', { role: 'admin' }), member('ana'), member('ben'), member('cleo')], timeOff: [], weekRows: [], defaults: [],
      schedules: [{ id: 1, period_start: nextMon, published: true, version: 4 }],
      shifts: [shift(1, 'ana', day, '12:00', '18:00'), shift(2, 'cleo', day, '08:00', '14:00')],
    }
    api = demoSwaps(db, { id: () => `s${++n}`, wait: async v => structuredClone(v ?? null), isAdmin: () => db.me === 'boss' }).api
  })
  it('offer, take, approve: the shift only moves at the end', async () => {
    const w = await as('ana').offerShift(1, 'exam')
    expect((await as('ben').getSwaps())[0]).toMatchObject({ live: true, note: 'exam', status: 'open' })
    await as('ben').takeShift(w.id)
    expect(db.shifts[0].user_id).toBe('ana')
    expect(await as('cleo').getSwaps()).toEqual([])
    await expect(as('ben').decideSwap(w.id, true)).rejects.toThrow()
    await as('boss').decideSwap(w.id, true)
    expect(db.shifts[0].user_id).toBe('ben')
    expect(db.schedules[0].version).toBe(5)
  })
  it('refuses what it should', async () => {
    await expect(as('ben').offerShift(1)).rejects.toThrow(/has changed/)
    const w = await as('ana').offerShift(1)
    await expect(as('ana').offerShift(1)).rejects.toThrow(/already offered/)
    await expect(as('ana').takeShift(w.id)).rejects.toThrow()
    await expect(as('cleo').takeShift(w.id)).rejects.toThrow(/already working/)
    await as('ben').takeShift(w.id)
    await expect(as('ben').takeShift(w.id)).rejects.toThrow(/isn’t open/)
    db.shifts[0].end_time = '17:00'
    await expect(as('boss').decideSwap(w.id, true)).rejects.toThrow(/has changed/)
    expect((await as('boss').getSwaps())[0].live).toBe(false)
  })
  it('people can change their minds until the manager answers', async () => {
    const w = await as('ana').offerShift(1)
    await as('ben').takeShift(w.id)
    expect((await as('ben').releaseShift(w.id)).status).toBe('open')
    await as('ben').takeShift(w.id)
    expect((await as('ana').withdrawOffer(w.id)).status).toBe('cancelled')
    await expect(as('boss').decideSwap(w.id, true)).rejects.toThrow()
  })
})
