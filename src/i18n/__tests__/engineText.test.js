import { describe, expect, it } from 'vitest'
import { violationText, unfilledText, reasonText } from '../engineText'
import { t } from '..'

// Tests run in English (no saved language, Node has no French navigator).
describe('engine text', () => {
  it('words a violation from its params', () => {
    const v = { code: 'min_rest', params: { name: 'Léo', date: '2026-12-07', date2: '2026-12-08', gapMinutes: 540, required: 11 }, message: 'x' }
    expect(violationText(v)).toBe('Léo gets only 9h of rest between Mon 7 Dec and Tue 8 Dec. The rules require 11h.')
  })
  it('words a pending time-off request differently from an approved one', () => {
    const v = { code: 'time_off', params: { name: 'Zoé', date: '2026-12-07', pending: 1 } }
    expect(violationText(v)).toBe('Zoé asked for time off on Mon 7 Dec (waiting for your answer).')
    expect(violationText({ ...v, params: { ...v.params, pending: 0 } })).toBe('Zoé is on approved time off on Mon 7 Dec.')
  })
  it('falls back to the English message when params are missing', () => {
    expect(violationText({ code: 'min_rest', message: 'Old message.' })).toBe('Old message.')
  })
  it('words why a shift stayed open', () => {
    const entry = { breakdown: { counts: { unavailable: 3 }, blocked: [{ name: 'Maya', code: 'min_rest' }], limits: { minRestHours: 11 } } }
    expect(unfilledText(entry)).toBe('3 unavailable; Maya would get less than 11h rest.')
    expect(unfilledText({ summary: 'Opening 2026-12-07 08:30–14:00: 2 unavailable.' })).toBe('2 unavailable.')
  })
  it('short reasons by code', () => {
    expect(reasonText({ code: 'time_off' })).toBe('On time off')
    expect(reasonText({ code: 'something_new', message: 'Fallback' })).toBe('Fallback')
  })
  it('does not double a full stop after an abbreviated date', () => {
    expect(t('timeOff.approvedToast', { name: 'Léo', dates: '9 – 10 déc.' })).toBe('Approved. Léo won’t be scheduled 9 – 10 déc.')
  })
  it('plurals and rich placeholders', () => {
    expect(t('schedule.toFill', { count: 1 })).toBe('1 shift to fill')
    expect(t('schedule.toFill', { count: 2 })).toBe('2 shifts to fill')
  })
})
