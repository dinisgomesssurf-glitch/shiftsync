import { describe, expect, it } from 'vitest'
import { rotaSheet, shiftLabel } from '../rotaSheet'

const weekStart = '2026-12-07'
const templates = [{ weekday: 0, name: 'Opening', start_time: '08:30', end_time: '14:00', role_id: null }, { weekday: 0, name: 'Bar', start_time: '08:30', end_time: '14:00', role_id: 'r1' }]
const roles = [{ id: 'r1', name: 'Barista' }]
const shift = (user_id, date, extra) => ({ id: user_id + date, user_id, date, start_time: '08:30', end_time: '14:00', role_id: null, kind: 'regular', ...extra })
const make = extra => rotaSheet({
  business: 'Sunny Side', weekStart, range: '7–13 Dec 2026', printed: 'As of today', templates, roles,
  members: [{ id: 'ana', name: 'Ana', hourly_rate: 21.75, target_hours: 37 }, { id: 'rui', name: 'Rui' }], shifts: [shift('ana', weekStart)],
  measure: (text, size) => text.length * size * 0.5, colors: {}, ...extra,
})
const texts = s => s.items.filter(i => i.type === 'text').map(i => i.text)

describe('printed week', () => {
  it('shows everyone, their shifts and what is still to fill', () => {
    const s = make({ open: [{ date: '2026-12-08', start: '13:00', end: '18:00', name: 'Closing' }] })
    expect(texts(s)).toEqual(expect.arrayContaining(['Sunny Side', '7–13 Dec 2026', 'Ana', 'Rui', '8:30–14', 'Opening', 'Still to fill', '13–18', 'Closing']))
    expect(texts(s)).not.toContain('Draft, may still change')
    expect(texts(make({ draft: true }))).toContain('Draft, may still change')
  })
  it('never prints pay or hours', () => {
    expect(texts(make()).join(' ')).not.toMatch(/21\.75|37/)
  })
  it('makes room for two shifts on one day, and tightens up for big teams', () => {
    const two = make({ shifts: [shift('ana', weekStart), shift('ana', weekStart, { id: 'x', start_time: '15:00', end_time: '18:00' })] })
    expect(two.height).toBeGreaterThan(make().height)
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}` }))
    expect(make({ members: many }).height).toBeLessThan(1700)
  })
  it('shortens long names to fit their column', () => {
    const s = make({ members: [{ id: 'ana', name: 'Maximiliana Alexandrina de Vasconcelos' }] })
    expect(texts(s).find(x => x.startsWith('Maxi'))).toMatch(/…$/)
  })
  it('names a shift after the usual shift with the same skill, then the skill', () => {
    expect(shiftLabel({ templates, roles }, shift('ana', weekStart), weekStart)).toBe('Opening')
    expect(shiftLabel({ templates, roles }, shift('ana', weekStart, { role_id: 'r1' }), weekStart)).toBe('Bar')
    expect(shiftLabel({ templates, roles }, shift('ana', '2026-12-08', { role_id: 'r1' }), weekStart)).toBe('Barista')
    expect(shiftLabel({ templates, roles }, shift('ana', '2026-12-08'), weekStart)).toBe('')
  })
})
