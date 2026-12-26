import { describe, expect, it } from 'vitest'
import { buildChangeEmail } from '../../../supabase/functions/notify-schedule-changes/email'

const base = {
  name: 'Zoé Lavoie', orgName: 'Bar <Soleil> & fils', weekStart: '2026-12-14', weekEnd: '2026-12-20', appUrl: 'https://app.example',
  changes: [
    { type: 'removed', date: '2026-12-14', start: '13:00', end: '18:00' },
    { type: 'moved', date: '2026-12-16', start: '08:30', end: '14:00', was: { start: '13:00', end: '18:00' } },
    { type: 'added', date: '2026-12-20', start: '12:00', end: '17:00' },
  ],
}

describe('change email', () => {
  it('lists only the changes, with a link to that week', () => {
    const { subject, html } = buildChangeEmail({ ...base, lang: 'en' })
    expect(subject).toBe('Your shifts changed: 14–20 Dec · Bar <Soleil> & fils')
    expect(html).toContain('Hi Zoé,')
    expect(html).toMatch(/Wednesday,? 16 Dec/)
    expect(html).toContain('8:30–14</strong>')
    expect(html).toContain('was 13–18')
    expect(html).toContain('https://app.example/shifts/2026-12-14')
  })
  it('speaks French with French times', () => {
    const { subject, html } = buildChangeEmail({ ...base, lang: 'fr-CA' })
    expect(subject).toContain('Vos quarts ont changé')
    expect(html).toContain('8h30–14h</strong>')
    expect(html).toContain('dimanche 20 déc.')
    expect(html).toContain('14–20 déc.</strong> Les quarts') // not two full stops
  })
  it('escapes names people typed in', () => {
    const { html } = buildChangeEmail({ ...base, name: '<img> x', lang: 'en' })
    expect(html).not.toContain('<img>')
    expect(html).toContain('Bar &lt;Soleil&gt; &amp; fils')
  })
  it('names both months when the week spans two', () => {
    expect(buildChangeEmail({ ...base, weekStart: '2026-12-28', weekEnd: '2027-01-03', lang: 'en' }).subject).toContain('28 Dec – 3 Jan')
  })
})
