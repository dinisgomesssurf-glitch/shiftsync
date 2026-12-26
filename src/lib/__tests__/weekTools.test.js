import { describe, expect, it } from 'vitest'
import { checkWeek, copyReport, copyWeek, openSlots, stillMatters, toSavePayload } from '../engineAdapter'
import { hasStarted } from '../dates'
import { sameWeek } from '../undo'
import { unfilledText } from '../../i18n/engineText'

const org = { id: 'o1', jurisdiction: 'CA-QC', min_staff_while_open: 1, rule_overrides: {}, assume_available: true }
const members = ['ana', 'rui', 'eva'].map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), target_hours: 20, max_hours: null, senior: true, roleIds: [], hourly_rate: null }))
const templates = [0, 1, 2].map(wd => ({ id: `t${wd}`, weekday: wd, name: 'Opening', start_time: '08:30', end_time: '14:00', role_id: null, min_workers: 2, target_workers: 2 }))
const hours = [0, 1, 2, 3, 4, 5, 6].map(i => ({ day_index: i, open_time: '08:30', close_time: '14:00' }))
const lastWeek = '2026-11-30', weekStart = '2026-12-07'
const ctx = { org, members, templates, weekRows: [], defaults: [], timeOff: [], rules: [], hours, weekStart }
const row = (id, user_id, date, extra = {}) => ({ id, user_id, date, start_time: '08:30', end_time: '14:00', break_minutes: 30, kind: 'regular', role_id: null, locked: true, ...extra })
const early = { date: '2026-12-01', time: '09:00' }

describe('copy last week', () => {
  it('moves every shift by whole weeks and unpins them', () => {
    const copy = copyWeek(ctx, [row(1, 'ana', '2026-11-30'), row(2, 'rui', '2026-12-02')], lastWeek, early)
    expect(copy.left).toEqual([])
    expect(copy.shifts.map(s => [s.memberId, s.date, s.locked])).toEqual([['ana', '2026-12-07', false], ['rui', '2026-12-09', false]])
    expect(toSavePayload(copy.shifts)[0]).toMatchObject({ user_id: 'ana', start_time: '08:30', end_time: '14:00', break_minutes: 30 })
  })

  it('leaves out what people can’t do this week, and says why', () => {
    const timeOff = [{ user_id: 'rui', start_date: '2026-12-07', end_date: '2026-12-07', status: 'approved' }]
    const defaults = [{ user_id: 'eva', weekday: 1, start_time: '00:00', end_time: '00:00' }]
    const from = [row(1, 'rui', '2026-11-30'), row(2, 'eva', '2026-11-30'), row(3, 'ana', '2026-12-01'), row(4, 'gone', '2026-12-02'), row(5, 'ana', '2026-12-02', { kind: 'trial' })]
    const copy = copyWeek({ ...ctx, timeOff, defaults }, from, lastWeek, early)
    expect(copy.shifts.map(s => s.memberId)).toEqual(['ana'])
    expect(copy.left.map(l => l.code)).toEqual(['time_off', 'unavailable', 'left_team'])
    const { unfilled } = copyReport(copy)
    expect(unfilled).toHaveLength(2) // Rui and Eva were on the same shift
    expect(unfilledText(unfilled[0])).toBe('Rui is on time off; Eva isn’t available.')
    expect(unfilledText(unfilled[1])).toBe('The person who had it has left the team.')
    // The gap it leaves shows up as an open shift.
    const rows = toSavePayload(copy.shifts).map((s, i) => ({ id: i, ...s }))
    expect(openSlots(templates, rows, weekStart).filter(o => o.weekday === 0)).toHaveLength(2)
  })

  it('copies nothing into days that already passed, and adds breaks the law asks for', () => {
    const now = { date: '2026-12-08', time: '08:30' }
    const copy = copyWeek(ctx, [row(1, 'ana', '2026-11-30'), row(2, 'ana', '2026-12-01'), row(3, 'ana', '2026-12-02', { break_minutes: 0 })], lastWeek, now)
    expect(copy.shifts.map(s => [s.date, s.breakMinutes])).toEqual([['2026-12-09', 30]])
  })
})

describe('what already happened', () => {
  const now = { date: '2026-12-09', time: '12:00' }
  it('knows when a shift has started', () => {
    expect(hasStarted('2026-12-08', '22:00', now)).toBe(true)
    expect(hasStarted('2026-12-09', '08:30', now)).toBe(true)
    expect(hasStarted('2026-12-09', '12:15', now)).toBe(false)
    expect(hasStarted('2026-12-10', '08:30', now)).toBe(false)
  })
  it('drops warnings about days that are over, keeps the rest', () => {
    const warnings = checkWeek(ctx, []).filter(v => stillMatters(v, now))
    expect(warnings.map(v => v.params.date)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(checkWeek(ctx, []).filter(v => stillMatters(v, { ...now, time: '15:00' }))).toHaveLength(4)
  })
  it('keeps whole-week warnings until the week is over', () => {
    const v = { code: 'max_weekly_hours', params: { date: weekStart } }
    expect(stillMatters(v, now)).toBe(true)
    expect(stillMatters(v, { date: '2026-12-14', time: '08:00' })).toBe(false)
  })
})

describe('undo check', () => {
  const a = toSavePayload([{ memberId: 'ana', date: weekStart, start: '08:30', end: '14:00' }, { memberId: 'rui', date: weekStart, start: '08:30', end: '14:00' }])
  it('ignores order but notices any change', () => {
    expect(sameWeek(a, [...a].reverse())).toBe(true)
    expect(sameWeek(a, a.slice(1))).toBe(false)
    expect(sameWeek(a, [a[0], { ...a[1], end_time: '15:00' }])).toBe(false)
    expect(sameWeek(a, [a[0], { ...a[1], locked: true }])).toBe(false)
  })
})
