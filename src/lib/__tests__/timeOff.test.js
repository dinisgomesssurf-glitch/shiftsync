import { describe, expect, it } from 'vitest'
import { clashes, covers, dayCount, groupRequests, pendingInWeek, shiftsDuring, timeOffOn } from '../timeOff'
import { runGenerator } from '../engineAdapter'

const row = (id, user_id, start_date, end_date, status, created_at = '2026-12-01T10:00:00Z') => ({ id, user_id, start_date, end_date, status, created_at })

describe('time-off helpers', () => {
  const list = [
    row('a', 'u1', '2026-12-09', '2026-12-10', 'pending'),
    row('b', 'u1', '2026-12-12', '2026-12-12', 'approved'),
    row('c', 'u2', '2026-12-09', '2026-12-09', 'rejected'),
    row('d', 'u2', '2026-11-20', '2026-11-21', 'approved'),
    row('e', 'u1', '2026-12-10', '2026-12-10', 'approved'),
  ]
  it('counts days including both ends', () => {
    expect(dayCount(list[0])).toBe(2)
    expect(dayCount(list[1])).toBe(1)
    expect(dayCount(row('x', 'u', '2026-12-28', '2027-01-03', 'pending'))).toBe(7)
    expect(covers(list[0], '2026-12-10')).toBe(true)
    expect(covers(list[0], '2026-12-11')).toBe(false)
  })
  it('shows approved over pending, and never declined', () => {
    expect(timeOffOn(list, 'u1', '2026-12-09')).toBe('pending')
    expect(timeOffOn(list, 'u1', '2026-12-10')).toBe('approved')
    expect(timeOffOn(list, 'u2', '2026-12-09')).toBe(null)
  })
  it('finds clashes with your own requests, ignoring declined ones', () => {
    expect(clashes(list, 'u1', '2026-12-11', '2026-12-13').map(t => t.id)).toEqual(['b'])
    expect(clashes(list, 'u2', '2026-12-09', '2026-12-09')).toEqual([])
  })
  it('groups requests into waiting, coming up and past', () => {
    const g = groupRequests(list, '2026-12-06')
    expect(g.pending.map(t => t.id)).toEqual(['a'])
    expect(g.upcoming.map(t => t.id)).toEqual(['e', 'b'])
    expect(g.past.map(t => t.id).sort()).toEqual(['c', 'd'])
  })
  it('lists pending requests touching a week, and shifts inside a request', () => {
    expect(pendingInWeek(list, '2026-12-07').map(t => t.id)).toEqual(['a'])
    expect(pendingInWeek(list, '2026-12-14')).toEqual([])
    const shifts = [{ user_id: 'u1', date: '2026-12-09' }, { user_id: 'u2', date: '2026-12-09' }, { user_id: 'u1', date: '2026-12-11' }]
    expect(shiftsDuring(shifts, list[0])).toHaveLength(1)
  })
})

describe('time off blocks scheduling', () => {
  const org = { id: 'o1', jurisdiction: 'CA-QC', generation_preset: 'balanced', min_staff_while_open: 0, rule_overrides: {}, assume_available: true }
  const members = ['u1', 'u2', 'u3'].map(id => ({ id, name: id, target_hours: 20, max_hours: null, senior: true, roleIds: [], hourly_rate: null }))
  const templates = [0, 1, 2, 3, 4, 5, 6].map(wd => ({ id: `t${wd}`, weekday: wd, name: 'Day', start_time: '09:00', end_time: '15:00', role_id: null, min_workers: 2, target_workers: 2 }))
  const hours = [0, 1, 2, 3, 4, 5, 6].map(i => ({ day_index: i, open_time: '09:00', close_time: '15:00' }))
  const weekStart = '2026-12-07'
  const base = { org, members, templates, weekRows: [], defaults: [], rules: [], hours, weekStart }
  const daysOf = (shifts, id) => shifts.filter(s => s.memberId === id).map(s => s.date)

  it('never places someone on approved time off', () => {
    const timeOff = [row('a', 'u1', '2026-12-08', '2026-12-10', 'approved')]
    for (const seed of [1, 2, 3]) {
      const { result } = runGenerator({ ...base, timeOff, seed })
      expect(daysOf(result.shifts, 'u1').filter(d => d >= '2026-12-08' && d <= '2026-12-10')).toEqual([])
    }
  })
  it('also blocks requests still waiting for an answer, but not declined ones', () => {
    const timeOff = [row('a', 'u1', '2026-12-08', '2026-12-09', 'pending'), row('b', 'u2', '2026-12-07', '2026-12-13', 'rejected')]
    const { input, result } = runGenerator({ ...base, timeOff, seed: 1 })
    expect(input.timeOff).toEqual([{ memberId: 'u1', startDate: '2026-12-08', endDate: '2026-12-09', status: 'pending' }])
    expect(daysOf(result.shifts, 'u1').filter(d => d === '2026-12-08' || d === '2026-12-09')).toEqual([])
    expect(daysOf(result.shifts, 'u2').length).toBeGreaterThan(0)
  })
})
