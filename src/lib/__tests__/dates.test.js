import { describe, expect, it } from 'vitest'
import { clockTime, nowLocal, quarterHours } from '../dates'

describe('time lists', () => {
  it('lists every quarter of an hour', () => {
    expect(quarterHours()).toHaveLength(96)
    expect(quarterHours().slice(0, 2)).toEqual(['00:00', '00:15'])
  })
  it('starts after a given time and runs past midnight, without the time itself', () => {
    const list = quarterHours('17:00')
    expect(list[0]).toBe('17:15')
    expect(list.at(-1)).toBe('16:45')
    expect(list).not.toContain('17:00')
    expect(list.indexOf('00:00')).toBe(list.indexOf('23:45') + 1)
  })
  it('writes times on the 24-hour clock', () => {
    expect([clockTime('08:30'), clockTime('14:00'), clockTime('00:00')]).toEqual(['8:30', '14:00', '0:00'])
  })
  it('gives this moment as a local date and time', () => {
    expect(nowLocal(new Date(2026, 11, 9, 7, 5))).toEqual({ date: '2026-12-09', time: '07:05' })
  })
})
