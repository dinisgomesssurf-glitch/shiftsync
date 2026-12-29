// The "your schedule is ready" email: words and layout, no network calls, so
// tests can render it. Colours follow src/styles.css.

export type Lang = 'en' | 'fr-CA'
// user_id is null for an open shift, or with a name for one worked by someone who has left.
export type Shift = { user_id: string | null; name: string; day_index: number; start_time: string; end_time: string; break_minutes: number }

const NB = '\u00a0'
// Email text per language. Keep in step with the app's wording (src/i18n).
export const TEXT = {
  en: {
    intl: 'en-GB',
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    published: 'Your schedule is ready', updated: 'Your latest schedule',
    subject: (range: string, org: string, update: boolean) => `${update ? 'Your latest schedule' : 'Your schedule'}: ${range} · ${org}`,
    hi: (n: string) => (n ? `Hi ${n},` : 'Hi,'),
    count: (n: number, hours: string) => (n === 0 ? 'You have no shifts this week.' : `You have ${n} ${n === 1 ? 'shift' : 'shifts'} this week, ${hours} in total.`),
    yours: 'Your shifts', team: 'The whole team', nobody: 'Nobody', open: 'Open shift', someone: 'Someone',
    brk: (m: number) => `${m} min break`, cta: 'See my shifts',
    footer: (o: string) => `You’re receiving this because you’re on the team at ${o} on ShiftSync.`,
  },
  'fr-CA': {
    intl: 'fr-CA',
    days: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    published: 'Votre horaire est prêt', updated: 'Votre horaire à jour',
    subject: (range: string, org: string, update: boolean) => `${update ? 'Votre horaire à jour' : 'Votre horaire'}${NB}: ${range} · ${org}`,
    hi: (n: string) => (n ? `Bonjour ${n},` : 'Bonjour,'),
    count: (n: number, hours: string) => (n === 0 ? 'Vous n’avez aucun quart cette semaine.' : `Vous avez ${n} ${n === 1 ? 'quart' : 'quarts'} cette semaine, ${hours} au total.`),
    yours: 'Vos quarts', team: 'Toute l’équipe', nobody: 'Personne', open: 'Quart libre', someone: 'Quelqu’un',
    brk: (m: number) => `pause de ${m}${NB}min`, cta: 'Voir mes quarts',
    footer: (o: string) => `Vous recevez ce courriel parce que vous faites partie de l’équipe de ${o} sur ShiftSync.`,
  },
}

export function esc(s: string) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

export function weekRange(start: string, end: string, lang: Lang) {
  const f = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString(TEXT[lang].intl, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `${f(start)} – ${f(end)}`
}

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export function minutesBetween(start: string, end: string) {
  const d = mins(end) - mins(start)
  return d <= 0 ? d + 1440 : d // overnight shift
}
/** "08:30" → "8:30" or "8h30", like the shift chips in the app. */
function shortTime(t: string, lang: Lang) {
  const [h, m] = t.slice(0, 5).split(':')
  if (lang === 'fr-CA') return `${Number(h)}h${m === '00' ? '' : m}`
  return m === '00' ? String(Number(h)) : `${Number(h)}:${m}`
}
const timeRange = (s: Shift, lang: Lang) => `${shortTime(s.start_time, lang)}–${shortTime(s.end_time, lang)}`
function hours(minutes: number, lang: Lang) {
  const n = new Intl.NumberFormat(TEXT[lang].intl, { maximumFractionDigits: 1 }).format(minutes / 60)
  return lang === 'fr-CA' ? `${n}${NB}h` : `${n}h`
}
/** Chip colours by time of day, as in the app (daypart() in src/lib/dates.js). */
function colours(s: Shift) {
  const start = mins(s.start_time)
  if (mins(s.end_time) <= start) return ['#3B2A4A', '#F4ECFB']
  return start < 600 ? ['#FFE8A3', '#5A4300'] : start < 720 ? ['#FFD2B0', '#6B2F06'] : ['#E2D4F5', '#40245F']
}

export function buildHtml(o: {
  userId: string
  name: string
  orgName: string
  start: string // Monday, YYYY-MM-DD
  end: string
  shifts: Shift[]
  showTeam: boolean // false when the business hides colleagues' shifts from this person
  appUrl: string
  update: boolean
  lang: Lang
}) {
  const tx = TEXT[o.lang]
  const byTime = (a: Shift, b: Shift) => a.start_time.localeCompare(b.start_time)
  const mine = o.shifts.filter(s => s.user_id === o.userId)
  const total = mine.reduce((acc, s) => acc + minutesBetween(s.start_time, s.end_time) - (s.break_minutes || 0), 0)
  const date = (i: number) => new Date(Date.parse(o.start + 'T00:00:00Z') + i * 86400000).getUTCDate()
  const chip = (s: Shift, text: string, big = false) => {
    const [bg, fg] = colours(s)
    return `<span style="display:inline-block;margin:2px 6px 2px 0;padding:${big ? '7px 12px' : '4px 9px'};border-radius:8px;background:${bg};color:${fg};font-size:${big ? 16 : 13}px;font-weight:600;line-height:1.3">${text}</span>`
  }
  const row = (i: number, cells: string) => `<tr>
      <td style="width:64px;padding:9px 0;border-top:1.5px solid #EBE3D6;vertical-align:top;font-size:14px;white-space:nowrap"><strong>${tx.days[i]}</strong> <span style="color:#8E8496">${date(i)}</span></td>
      <td style="padding:7px 0;border-top:1.5px solid #EBE3D6">${cells}</td></tr>`
  const table = (rows: string) => `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-bottom:24px">${rows}</table>`
  const title = (text: string) => `<h2 style="margin:0 0 8px;font-size:16px;font-weight:700">${text}</h2>`

  const mineRows = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const day = mine.filter(s => s.day_index === i).sort(byTime)
    return day.length ? row(i, day.map(s => chip(s, timeRange(s, o.lang), true) + (s.break_minutes ? `<span style="font-size:13px;color:#5E5368">${tx.brk(s.break_minutes)}</span>` : '')).join('<br>')) : ''
  }).join('')
  const teamRows = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const day = o.shifts.filter(s => s.day_index === i).sort(byTime)
    return row(i, day.length
      ? day.map(s => chip(s, `${s.user_id === o.userId ? `<u>${esc(s.name)}</u>` : esc(s.name || (s.user_id ? tx.someone : tx.open))} ${timeRange(s, o.lang)}`)).join('')
      : `<span style="font-size:13px;color:#8E8496">${tx.nobody}</span>`)
  }).join('')

  return `<!doctype html>
<html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFFBF6;margin:0;padding:24px 12px;color:#2A1F33">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:18px;padding:28px 24px;border:1.5px solid #EBE3D6">
  <div style="font-size:14px;font-weight:600;color:#5E5368;margin-bottom:4px">${esc(o.orgName)} · ${esc(weekRange(o.start, o.end, o.lang))}</div>
  <h1 style="margin:0 0 18px;font-size:25px;line-height:1.2;font-weight:700">${o.update ? tx.updated : tx.published}</h1>
  <p style="font-size:15px;margin:0 0 6px;line-height:1.5">${tx.hi(esc((o.name || '').trim().split(/\s+/)[0]))}</p>
  <p style="font-size:15px;margin:0 0 22px;line-height:1.5">${tx.count(mine.length, hours(total, o.lang))}</p>
  ${mine.length ? title(tx.yours) + table(mineRows) : ''}
  <div style="text-align:center;margin:4px 0 30px">
    <a href="${esc(o.appUrl)}/shifts/${esc(o.start)}" style="display:inline-block;background:#FF8A3D;color:#2A1F33;text-decoration:none;padding:13px 28px;border-radius:999px;font-weight:700;font-size:16px">${tx.cta}</a>
  </div>
  ${o.showTeam ? title(tx.team) + table(teamRows) : ''}
  <div style="font-size:12px;line-height:1.5;color:#756B7E;text-align:center">${tx.footer(esc(o.orgName))}</div>
</div>
</body></html>`
}
