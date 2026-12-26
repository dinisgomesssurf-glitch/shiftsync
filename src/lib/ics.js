// The calendar file behind "Add to my calendar". api/calendar.js runs this on the
// server, so it can't import anything that needs the browser or the app's i18n.
// Calendar apps only understand plain text here, so the few words it needs in each
// language are below. Keep them in step with src/i18n.
const TEXT = {
  en: { calendar: 'My shifts', shift: b => `Shift at ${b}`, trial: b => `Trial shift at ${b}`, break: m => `${m} min break` },
  fr: { calendar: 'Mes quarts', shift: b => `Quart chez ${b}`, trial: b => `Quart d’essai chez ${b}`, break: m => `Pause de ${m} min` },
}

const MINUTE = 60_000, DAY = 86_400_000
/** 2026-12-07T13:30:00Z → "20261207T133000Z" */
const stamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '')
const escape = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Lines may be at most 75 bytes; longer ones continue on the next line after a space. */
function fold(line) {
  const out = []
  let part = '', size = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    if (size + n > (out.length ? 74 : 75)) { out.push(part); part = ''; size = 0 }
    part += ch; size += n
  }
  return [...out, part].join('\r\n ')
}

const formats = new Map()
/** How far ahead of UTC a time zone is at a moment, in ms. An unknown zone counts as Lisbon, the database's default. */
function offset(ms, timeZone) {
  if (!formats.has(timeZone)) {
    const make = tz => new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    let f
    try { f = make(timeZone || 'Europe/Lisbon') } catch { f = make('Europe/Lisbon') }
    formats.set(timeZone, f)
  }
  const p = Object.fromEntries(formats.get(timeZone).formatToParts(ms).map(x => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms
}

/** The moment it is `date` `time` on the clock in that time zone (ms). Follows summer and winter time. */
export function zonedTime(date, time, timeZone) {
  const wall = Date.parse(`${date}T00:00:00Z`) + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))) * MINUTE
  const guess = wall - offset(wall, timeZone)
  return wall - offset(guess, timeZone)
}

/**
 * shifts: [{ org, business, timezone, date, start, end, break, kind, role, name }], as calendar_feed() returns them.
 * lang: 'fr…' for French, anything else is English. appUrl: where "see it in ShiftSync" points.
 */
export function shiftsCalendar(shifts, { lang = 'en', appUrl = '', now = Date.now() } = {}) {
  const tx = TEXT[String(lang).startsWith('fr') ? 'fr' : 'en']
  const seen = {}
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShiftSync//My shifts//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escape(tx.calendar)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ]
  for (const s of shifts || []) {
    const start = zonedTime(s.date, s.start, s.timezone)
    const nextDay = s.end <= s.start ? new Date(Date.parse(`${s.date}T00:00:00Z`) + DAY).toISOString().slice(0, 10) : s.date
    // Rebuilding a week gives every shift a new database id, so the id here comes from
    // what the shift is. An unchanged shift stays the same event, with the person's own reminder.
    const key = `${s.org}-${s.date}-${s.start.replace(':', '')}`
    seen[key] = (seen[key] || 0) + 1
    const about = [[s.name, s.role].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '), s.break ? tx.break(s.break) : '', appUrl].filter(Boolean).join('\n')
    lines.push('BEGIN:VEVENT',
      `UID:${key}${seen[key] > 1 ? `-${seen[key]}` : ''}@shiftsync`,
      `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(zonedTime(nextDay, s.end, s.timezone))}`,
      `SUMMARY:${escape((s.kind === 'trial' ? tx.trial : tx.shift)(s.business))}`,
      ...(about ? [`DESCRIPTION:${escape(about)}`] : []),
      'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
