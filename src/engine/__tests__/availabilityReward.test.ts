import { describe, expect, it } from 'vitest'
import { generate, getRulePack } from '../index'
import type { AvailabilityWindow, GenerateInput, Member } from '../index'
import { addDays } from '../time'

// A small café: one 6-hour shift a day, 1 person needed, open 7 days (42h of work).
const start = '2026-09-07'
const days = (id: string, ds: number[]): AvailabilityWindow[] =>
  ds.map(d => ({ memberId: id, date: addDays(start, d), start: '08:00', end: '18:00' }))

function cafe(members: Member[], availability: AvailabilityWindow[]): GenerateInput {
  return {
    periodStart: start, periodEnd: addDays(start, 6), rulePack: getRulePack('PT'),
    members, availability, checkAvailability: true,
    templates: [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ id: `d${weekday}`, weekday, name: 'Day', start: '09:00', end: '15:00', min: 1, target: 1 })),
  }
}
const hours = (r: ReturnType<typeof generate>, id: string) => r.members.find(m => m.memberId === id)!.hours
const fair = (r: ReturnType<typeof generate>, id: string) => r.members.find(m => m.memberId === id)!.fairTarget

describe('more availability earns more hours', () => {
  it('same target: the person free 5 days gets more than the person free 2 days', () => {
    const r = generate(cafe(
      [{ id: 'wide', name: 'Wide', targetHours: 30 }, { id: 'narrow', name: 'Narrow', targetHours: 30 }, { id: 'mid', name: 'Mid', targetHours: 30 }],
      [...days('wide', [0, 1, 2, 3, 4]), ...days('narrow', [5, 6]), ...days('mid', [0, 2, 4, 5, 6])],
    ))
    expect(r.score.mandatoryFilled).toBe(7)
    expect(fair(r, 'wide')).toBeGreaterThan(fair(r, 'narrow'))
    expect(hours(r, 'wide')).toBeGreaterThan(hours(r, 'narrow'))
  })

  it('no targets: hours follow availability instead of equal shares', () => {
    const r = generate(cafe(
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      [...days('a', [0, 1, 2, 3, 4, 5]), ...days('b', [0, 1, 2, 3, 4, 5, 6])],
    ))
    // B offers every day A does plus Sunday, so B's fair share is bigger.
    expect(fair(r, 'b')).toBeGreaterThan(fair(r, 'a'))
    expect(hours(r, 'b')).toBeGreaterThan(hours(r, 'a'))
  })

  it('a target is still respected: extra availability does not push someone far past it while others have room', () => {
    const r = generate(cafe(
      [{ id: 'keen', name: 'Keen', targetHours: 12 }, { id: 'other', name: 'Other', targetHours: 40 }],
      [...days('keen', [0, 1, 2, 3, 4, 5, 6]), ...days('other', [0, 1, 2, 3, 4, 5, 6])],
    ))
    expect(fair(r, 'keen')).toBe(12)
    expect(hours(r, 'keen')).toBeLessThanOrEqual(12)
  })

  it('reports the hours each person offered', () => {
    const r = generate(cafe([{ id: 'a', name: 'A' }], days('a', [0, 1])))
    // free 08–18 but the only work is 09–15, so 6h a day counts
    expect(r.members[0].offeredHours).toBe(12)
  })
})
