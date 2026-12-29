import { describe, expect, it } from 'vitest'
import { openDays, suggestShifts, suggestWeekend, templateRows, weekendHoursDiffer } from '../setup'

const names = { day: 'Day', opening: 'Opening', closing: 'Closing' }
const day = (open_time, close_time) => ({ open_time, close_time })
const closed = day('00:00', '00:00')
const same = Array.from({ length: 7 }, () => day('08:30', '18:00'))
const juiceBar = [...Array.from({ length: 5 }, () => day('08:30', '18:00')), day('08:00', '17:00'), day('08:00', '17:00')]

describe('setup: suggested shifts', () => {
  it('two overlapping shifts for a long day, one for a short day', () => {
    expect(suggestShifts(day('08:30', '18:00'), names)).toEqual([
      { name: 'Opening', start: '08:30', end: '13:45', people: 1 }, { name: 'Closing', start: '12:45', end: '18:00', people: 1 },
    ])
    expect(suggestShifts(day('10:00', '15:00'), names)).toEqual([{ name: 'Day', start: '10:00', end: '15:00', people: 1 }])
    expect(suggestShifts(undefined, names)).toEqual([])
  })
  it('a bar that closes after midnight', () => {
    expect(suggestShifts(day('16:00', '02:00'), names)).toEqual([
      { name: 'Opening', start: '16:00', end: '21:30', people: 1 }, { name: 'Closing', start: '20:30', end: '02:00', people: 1 },
    ])
  })
})

describe('setup: weekends', () => {
  const week = suggestShifts(same[0], names)
  it('same hours: the same shifts with twice the people', () => {
    expect(weekendHoursDiffer(same)).toBe(false)
    expect(suggestWeekend(same, week, names)).toEqual(week.map(s => ({ ...s, people: 2 })))
  })
  it('other hours: shifts that fit those hours', () => {
    expect(weekendHoursDiffer(juiceBar)).toBe(true)
    const weekend = suggestWeekend(juiceBar, week, names)
    expect(weekend.map(s => [s.start, s.end])).toEqual([['08:00', '13:00'], ['12:00', '17:00']])
  })
  it('closed at weekends, or open only then: nothing to compare', () => {
    expect(weekendHoursDiffer([...same.slice(0, 5), closed, closed])).toBe(false)
    expect(weekendHoursDiffer([closed, closed, closed, closed, closed, same[5], same[6]])).toBe(false)
    expect(openDays([...same.slice(0, 5), closed, same[6]])).toEqual({ week: [0, 1, 2, 3, 4], weekend: [6] })
  })
})

describe('setup: rows to save', () => {
  const week = [{ name: ' Opening ', start: '08:30', end: '14:00', people: '1' }]
  it('one list covers every open day', () => {
    const rows = templateRows([...same.slice(0, 6), closed], week, null)
    expect(rows.map(r => r.weekday)).toEqual([0, 1, 2, 3, 4, 5])
    expect(rows[0]).toEqual({ weekday: 0, name: 'Opening', start_time: '08:30', end_time: '14:00', min_workers: 1, target_workers: 1 })
  })
  it('a weekend list replaces the weekday one on Saturday and Sunday', () => {
    const rows = templateRows(juiceBar, week, [{ name: 'Brunch', start: '08:00', end: '14:00', people: 3 }])
    expect(rows.filter(r => r.weekday >= 5).map(r => [r.weekday, r.name, r.min_workers])).toEqual([[5, 'Brunch', 3], [6, 'Brunch', 3]])
    expect(rows.filter(r => r.weekday < 5)).toHaveLength(5)
  })
  it('skips lines without a name or times', () => {
    expect(templateRows(same, [{ name: '', start: '08:00', end: '12:00', people: 1 }, { name: 'X', start: '', end: '12:00', people: 1 }, { name: 'Y', start: '09:00', end: '09:00', people: 1 }], null)).toEqual([])
  })
})
