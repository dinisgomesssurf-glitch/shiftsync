import { describe, expect, it } from 'vitest'
import { shiftsCalendar, zonedTime } from '../ics'
import { timezoneFor } from '../places'

const shift = { org: 'o1', business: 'Café Sol, Baixa', timezone: 'Europe/Lisbon', date: '2026-12-07', start: '08:30', end: '14:00', break: 30, kind: 'regular', role: 'Barista', name: 'Opening' }
const now = Date.parse('2026-12-05T10:00:00Z')
const unfold = ics => ics.replace(/\r\n /g, '').split('\r\n')
const iso = ms => new Date(ms).toISOString()

describe('zonedTime', () => {
  it('follows winter and summer time in the business’s own zone', () => {
    expect(iso(zonedTime('2026-12-07', '08:30', 'America/Toronto'))).toBe('2026-12-07T13:30:00.000Z')
    expect(iso(zonedTime('2026-07-07', '08:30', 'America/Toronto'))).toBe('2026-07-07T12:30:00.000Z')
    expect(iso(zonedTime('2026-07-07', '08:30', 'Europe/Lisbon'))).toBe('2026-07-07T07:30:00.000Z')
    expect(iso(zonedTime('2026-07-07', '00:00', 'America/Vancouver'))).toBe('2026-07-07T07:00:00.000Z')
  })
  it('gets both sides of the night the clocks change right', () => {
    // Quebec, 1 November 2026: the clocks go back at 2:00.
    expect(iso(zonedTime('2026-10-31', '22:00', 'America/Toronto'))).toBe('2026-11-01T02:00:00.000Z')
    expect(iso(zonedTime('2026-11-01', '03:00', 'America/Toronto'))).toBe('2026-11-01T08:00:00.000Z')
    // Lisbon, 29 March 2026: the clocks go forward at 1:00.
    expect(iso(zonedTime('2026-03-29', '00:30', 'Europe/Lisbon'))).toBe('2026-03-29T00:30:00.000Z')
    expect(iso(zonedTime('2026-03-29', '09:00', 'Europe/Lisbon'))).toBe('2026-03-29T08:00:00.000Z')
  })
  it('treats an unknown zone as Lisbon instead of failing', () => {
    expect(iso(zonedTime('2026-12-07', '08:30', 'Nowhere/Land'))).toBe('2026-12-07T08:30:00.000Z')
  })
})

describe('shiftsCalendar', () => {
  it('writes one event per shift, with the name, skill and break', () => {
    const lines = unfold(shiftsCalendar([shift], { now, appUrl: 'https://x.test/shifts' }))
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('DTSTART:20261207T083000Z')
    expect(lines).toContain('DTEND:20261207T140000Z')
    expect(lines).toContain('SUMMARY:Shift at Café Sol\\, Baixa')
    expect(lines).toContain('DESCRIPTION:Opening · Barista\\n30 min break\\nhttps://x.test/shifts')
    expect(lines).toContain('X-WR-CALNAME:My shifts')
    expect(lines.slice(-2)).toEqual(['END:VCALENDAR', ''])
  })
  it('ends an overnight shift the next day', () => {
    const lines = unfold(shiftsCalendar([{ ...shift, start: '20:00', end: '02:00' }], { now }))
    expect(lines).toContain('DTSTART:20261207T200000Z')
    expect(lines).toContain('DTEND:20261208T020000Z')
  })
  it('keeps the same event id when the week is rebuilt, and never repeats one', () => {
    const ids = list => unfold(shiftsCalendar(list, { now })).filter(l => l.startsWith('UID:'))
    expect(ids([shift])).toEqual(ids([{ ...shift, end: '15:00', break: 0 }]))
    expect(new Set(ids([shift, { ...shift, end: '12:00' }, { ...shift, date: '2026-12-08' }, { ...shift, org: 'o2' }])).size).toBe(4)
  })
  it('speaks French, and names trial shifts', () => {
    const lines = unfold(shiftsCalendar([shift, { ...shift, kind: 'trial' }], { now, lang: 'fr-CA' }))
    expect(lines).toContain('X-WR-CALNAME:Mes quarts')
    expect(lines).toContain('SUMMARY:Quart d’essai chez Café Sol\\, Baixa')
  })
  it('folds long lines at 75 bytes without cutting a letter in half', () => {
    const long = 'Boulangerie et pâtisserie à l’épicerie du Vieux-Montréal, côté fleuve; la grande 🥐'
    const ics = shiftsCalendar([{ ...shift, business: long }], { now })
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(unfold(ics)).toContain(`SUMMARY:Shift at ${long.replace(/([,;])/g, '\\$1')}`)
  })
  it('is a valid empty calendar without shifts', () => {
    expect(shiftsCalendar([], { now })).toMatch(/^BEGIN:VCALENDAR\r\n[\s\S]*END:VCALENDAR\r\n$/)
  })
})

describe('timezoneFor', () => {
  it('uses the zone of the place, or the manager’s own where the place has several', () => {
    expect(timezoneFor('CA-QC', 'Europe/Lisbon')).toBe('America/Toronto')
    expect(timezoneFor('PT', 'Atlantic/Azores')).toBe('Atlantic/Azores')
    expect(timezoneFor('CA-BC', 'America/Toronto')).toBe('America/Vancouver')
    expect(timezoneFor('XX', 'America/Toronto')).toBe('Europe/Lisbon')
  })
})
