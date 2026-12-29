import { describe, expect, it } from 'vitest'
import { buildSlots, generate } from '../generate'
import { getRulePack } from '../rulePacks'
import type { GenerateInput, Shift } from '../types'

// Rebuilding a week that is already under way: what has started is left alone.
const members = ['ana', 'rui', 'eva'].map(id => ({ id, name: id, targetHours: 20 }))
const templates = [0, 1, 2, 3, 4, 5, 6].flatMap(weekday => [
  { id: `o${weekday}`, weekday, name: 'Opening', start: '08:30', end: '13:00', min: 1, target: 1 },
  { id: `c${weekday}`, weekday, name: 'Closing', start: '13:00', end: '18:00', min: 1, target: 1 },
])
const base: GenerateInput = {
  periodStart: '2026-12-07', periodEnd: '2026-12-13', rulePack: getRulePack('CA-QC'), members, templates, checkAvailability: false, seed: 3,
}
const wednesdayNoon = { date: '2026-12-09', time: '12:00' }

describe('notBefore', () => {
  it('makes no shifts for days that passed, or for shifts that already started today', () => {
    const slots = buildSlots({ ...base, notBefore: wednesdayNoon })
    expect(slots.map(s => `${s.date} ${s.start}`)[0]).toBe('2026-12-09 13:00')
    expect(slots).toHaveLength(9) // Wednesday closing + 4 days x 2
    expect(buildSlots(base)).toHaveLength(14)
  })
  it('counts a shift starting right now as started', () => {
    expect(buildSlots({ ...base, notBefore: { date: '2026-12-13', time: '13:00' } })).toEqual([])
  })
  it('keeps the shifts that already happened, and their hours still count', () => {
    const worked: Shift[] = ['2026-12-07', '2026-12-08'].map((date, i) => ({ id: `w${i}`, memberId: 'ana', date, start: '08:30', end: '18:00', breakMinutes: 30, locked: true }))
    const r = generate({ ...base, lockedShifts: worked, notBefore: wednesdayNoon })
    expect(r.shifts.filter(s => s.date < '2026-12-09')).toEqual(worked)
    expect(r.unfilled).toEqual([])
    expect(r.members.find(m => m.memberId === 'ana')!.hours).toBeGreaterThanOrEqual(18)
  })
  it('does not ask for a must-work person on a day that is over', () => {
    const rules = [{ type: 'required_on_shift' as const, memberId: 'rui', weekday: 0, start: '08:30', end: '13:00' }]
    const r = generate({ ...base, rules, notBefore: wednesdayNoon })
    expect(r.shifts.some(s => s.date === '2026-12-07')).toBe(false)
  })
})
