import { describe, expect, it } from 'vitest'
import { dayGroups, firstDay, hoursCheck, nextShift, openingWeek, shiftChanges, shiftName, workingWith } from '../rota'
import { phoneKind } from '../install'

const s = (user_id, date, start_time, end_time, more = {}) => ({ id: `${user_id}-${date}-${start_time}`, user_id, date, start_time, end_time, ...more })
const MON = '2026-12-14', TUE = '2026-12-15', SUN = '2026-12-20'

describe('shiftChanges', () => {
  const before = [s('ana', MON, '08:30', '14:00'), s('ana', TUE, '08:30', '14:00'), s('ben', MON, '13:00', '18:00')]

  it('finds nothing when only the ids and the time format differ', () => {
    const rebuilt = before.map(x => ({ ...x, id: 'new', start_time: x.start_time + ':00', end_time: x.end_time + ':00' })).reverse()
    expect(shiftChanges(before, rebuilt)).toEqual([])
  })
  it('new times on the same day are one change, with the old times', () => {
    const after = [s('ana', MON, '10:00', '16:00'), ...before.slice(1)]
    expect(shiftChanges(before, after)).toEqual([{ userId: 'ana', changes: [{ type: 'moved', date: MON, start: '10:00', end: '16:00', was: { start: '08:30', end: '14:00' } }] }])
  })
  it('giving a shift to someone else tells both people', () => {
    const after = [...before.slice(0, 2), s('ana', MON, '13:00', '18:00')]
    const out = Object.fromEntries(shiftChanges(before, after).map(p => [p.userId, p.changes.map(c => c.type)]))
    expect(out).toEqual({ ana: ['added'], ben: ['removed'] })
  })
  it('keeps two shifts on one day apart', () => {
    const two = [s('ana', MON, '08:00', '11:00'), s('ana', MON, '15:00', '18:00')]
    expect(shiftChanges(two, [two[1]])[0].changes).toEqual([{ type: 'removed', date: MON, start: '08:00', end: '11:00' }])
  })
  it('two identical shifts, one removed, is one change', () => {
    const twice = [s('ana', MON, '08:00', '11:00'), s('ana', MON, '08:00', '11:00')]
    expect(shiftChanges(twice, twice.slice(1))[0].changes).toHaveLength(1)
  })
  it('ignores days that are over and shifts nobody holds', () => {
    expect(shiftChanges(before, [before[1], before[2]], TUE)).toEqual([])
    expect(shiftChanges([], [s(null, MON, '08:00', '12:00')])).toEqual([])
  })
})

describe('hoursCheck', () => {
  const m = (target_hours, max_hours = null) => ({ target_hours, max_hours })
  it('says nothing when hours are close to what they’d like', () => {
    expect(hoursCheck(16, m(16))).toBeNull()
    expect(hoursCheck(33, m(32))).toBeNull()
    expect(hoursCheck(11, m(10))).toBeNull()
    expect(hoursCheck(14, m(16))).toBeNull()
    expect(hoursCheck(20, m(null))).toBeNull()
  })
  it('flags hours well over what they’d like, and over their limit first', () => {
    expect(hoursCheck(15, m(12))).toEqual({ kind: 'over', by: 3 })
    expect(hoursCheck(15, m(12, 14))).toEqual({ kind: 'max', by: 1 })
    expect(hoursCheck(15, m(null, 14))).toEqual({ kind: 'max', by: 1 })
  })
  it('flags few hours against the fair share, not against hours they can’t work anyway', () => {
    expect(hoursCheck(6, m(16))).toEqual({ kind: 'under', by: 10 })
    expect(hoursCheck(6, m(16), 7)).toBeNull() // only free one day: 7h is their share
    expect(hoursCheck(6, m(16), 12)).toEqual({ kind: 'under', by: 6 })
    expect(hoursCheck(16, m(16), 24)).toBeNull() // never expects more than they'd like
  })
})

describe('next shift', () => {
  const list = [s('ana', TUE, '08:30', '14:00'), s('ana', MON, '22:00', '02:00')]
  it('picks the earliest one that isn’t over', () => {
    expect(nextShift(list, new Date(2026, 11, 14, 9)).shift.date).toBe(MON)
    expect(nextShift(list, new Date(2026, 11, 15, 3)).shift.date).toBe(TUE)
    expect(nextShift(list, new Date(2026, 11, 15, 14))).toBeNull()
  })
  it('knows when they are on right now, also past midnight', () => {
    expect(nextShift(list, new Date(2026, 11, 15, 1))).toMatchObject({ now: true, shift: { date: MON } })
    expect(nextShift(list, new Date(2026, 11, 14, 21))).toMatchObject({ now: false })
  })
  it('lists who works at the same time, overnight included', () => {
    const night = s('ana', MON, '22:00', '02:00')
    const others = [night, s('ben', MON, '20:00', '23:00'), s('cat', TUE, '01:00', '05:00'), s('dan', MON, '18:00', '22:00'), s(null, MON, '22:00', '02:00')]
    expect(workingWith(night, others).map(o => o.user_id)).toEqual(['ben', 'cat'])
  })
})

describe('openingWeek', () => {
  const sunday = h => new Date(2026, 11, 20, h)
  const base = { thisWeek: MON, nextPublished: true, myShifts: [] }
  it('opens next week on Sunday evening once it is published', () => {
    expect(openingWeek({ ...base, now: sunday(18) })).toBe('2026-12-21')
    expect(openingWeek({ ...base, now: sunday(12) })).toBe(MON)
    expect(openingWeek({ ...base, now: new Date(2026, 11, 19, 18) })).toBe(MON)
    expect(openingWeek({ ...base, nextPublished: false, now: sunday(18) })).toBe(MON)
  })
  it('waits until today’s shift is over', () => {
    const myShifts = [s('ana', SUN, '12:00', '19:00')]
    expect(openingWeek({ ...base, myShifts, now: sunday(18) })).toBe(MON)
    expect(openingWeek({ ...base, myShifts, now: sunday(19) })).toBe('2026-12-21')
  })
})

describe('showing a day', () => {
  const templates = [
    { weekday: 0, name: 'Opening', start_time: '08:30', end_time: '14:00', role_id: null },
    { weekday: 0, name: 'Kitchen', start_time: '08:30', end_time: '14:00', role_id: 'k' },
    { weekday: 0, name: 'Closing', start_time: '13:00', end_time: '18:00', role_id: null },
  ]
  it('names a shift by its day, times and skill', () => {
    expect(shiftName(templates, s('ana', MON, '08:30:00', '14:00:00'))).toBe('Opening')
    expect(shiftName(templates, s('ana', MON, '08:30', '14:00', { role_id: 'k' }))).toBe('Kitchen')
    expect(shiftName(templates, s('ana', TUE, '08:30', '14:00'))).toBeNull()
    expect(shiftName(templates, s('ana', MON, '08:30', '15:00'))).toBeNull()
  })
  it('puts people and empty places of the same shift together, in order of time', () => {
    const open = [{ key: 'a', date: MON, start: '13:00', end: '18:00', name: 'Closing', required: true }, { key: 'b', date: TUE, start: '13:00', end: '18:00', name: 'Closing', required: true }]
    const groups = dayGroups({ date: MON, templates, open, shifts: [s('ben', MON, '13:00', '18:00'), s('ana', MON, '08:30', '14:00'), s('cat', TUE, '08:30', '14:00'), s(null, MON, '09:00', '10:00')] })
    expect(groups.map(g => [g.name, g.shifts.map(x => x.user_id), g.open.map(o => o.key)])).toEqual([['Opening', ['ana'], []], ['Closing', ['ben'], ['a']]])
  })
  it('opens on today, or on Monday in any other week', () => {
    expect(firstDay(MON, TUE)).toBe(1)
    expect(firstDay(MON, SUN)).toBe(6)
    expect(firstDay(MON, '2026-12-26')).toBe(0)
  })
})

describe('phoneKind', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
  it('knows phones from computers and from browsers inside other apps', () => {
    expect(phoneKind(ios, 5)).toBe('ios')
    expect(phoneKind(android, 5)).toBe('android')
    expect(phoneKind(ios.replace(' Safari/604.1', ' Instagram 300'), 5)).toBeNull()
    expect(phoneKind(android.replace('; K)', '; K; wv)'), 5)).toBeNull()
    expect(phoneKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36', 0)).toBeNull()
    expect(phoneKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.5 Safari/605.1.15', 0)).toBeNull()
  })
})
