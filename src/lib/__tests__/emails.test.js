// The emails are built by the edge functions in supabase/functions. Their
// email.ts files make no network calls, so the wording can be tested here.
import { describe, expect, it } from 'vitest'
import * as schedule from '../../../supabase/functions/notify-schedule/email.ts'
import * as availability from '../../../supabase/functions/notify-availability/email.ts'

const shift = (user_id, name, day_index, start_time, end_time, break_minutes = 0) => ({ user_id, name, day_index, start_time, end_time, break_minutes })
const shifts = [
  shift('leo', 'Léo Gagnon', 0, '08:30', '14:00', 30), shift('leo', 'Léo Gagnon', 5, '12:00', '17:00'),
  shift('sara', 'Sara <b>Roy', 0, '13:00', '18:00'), shift(null, '', 6, '22:00', '04:00'),
]
const base = { userId: 'leo', name: 'Léo Gagnon', orgName: 'Sunny & Side', start: '2026-12-28', end: '2027-01-03', shifts, showTeam: true, appUrl: 'https://x.test', update: false, lang: 'en' }
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ')

describe('schedule email', () => {
  it('leads with the person’s own shifts and hours', () => {
    const t = text(schedule.buildHtml(base))
    expect(t).toContain('Hi Léo,')
    expect(t).toContain('You have 2 shifts this week, 10h in total.')
    expect(t).toContain('8:30–14')
    expect(t).toContain('30 min break')
    expect(schedule.buildHtml(base)).toContain('https://x.test/shifts/2026-12-28')
  })
  it('is French from subject to footer for a French-speaking manager', () => {
    const html = schedule.buildHtml({ ...base, lang: 'fr-CA' })
    const t = text(html)
    expect(html).toContain('<html lang="fr-CA">')
    expect(t).toContain('Bonjour Léo,')
    expect(t).toContain('Vous avez 2 quarts cette semaine, 10 h au total.')
    expect(t).toContain('8h30–14h')
    expect(t).not.toMatch(/shift|Mon |break|Open/)
    expect(schedule.TEXT['fr-CA'].subject('28 déc. – 3 janv.', 'Sunny', false)).toBe('Votre horaire\u00a0: 28 déc. – 3 janv. · Sunny')
  })
  it('names people who worked and have since left, instead of calling their shift open', () => {
    const t = text(schedule.buildHtml({ ...base, shifts: [...shifts.slice(0, 3), shift(null, 'Noa Tremblay', 1, '09:00', '12:00')] }))
    expect(t).toContain('Noa Tremblay')
    expect(t).not.toContain('Open shift')
  })
  it('hides colleagues when the business does', () => {
    const t = text(schedule.buildHtml({ ...base, showTeam: false }))
    expect(t).not.toContain('Sara')
    expect(t).not.toContain('Open shift')
    expect(t).toContain('8:30–14')
  })
  it('escapes names, and says so when there are no shifts', () => {
    const html = schedule.buildHtml({ ...base, userId: 'zoe', name: 'Zoé' })
    expect(html).toContain('Sara &lt;b&gt;Roy')
    expect(html).toContain('Sunny &amp; Side')
    expect(text(html)).toContain('You have no shifts this week.')
  })
  it('has the same words in both languages', () => {
    for (const { TEXT } of [schedule, availability]) expect(Object.keys(TEXT['fr-CA'])).toEqual(Object.keys(TEXT.en))
  })
})

describe('availability reminder', () => {
  it('links straight to the availability screen', () => {
    const html = availability.buildHtml({ name: 'Zoé Lavoie', orgName: 'Sunny & Side', appUrl: 'https://x.test', lang: 'fr-CA' })
    expect(html).toContain('https://x.test/availability')
    expect(text(html)).toContain('Bonjour Zoé, Votre gestionnaire prépare l’horaire')
  })
})
