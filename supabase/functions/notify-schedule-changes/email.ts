// The "your shifts changed" email. No imports besides types, so tests can render it.
import type { Change } from './changes.ts'

export type Lang = 'en' | 'fr-CA'

const esc = (s: string) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

// Keep in step with the app's wording (src/i18n).
const TEXT = {
  en: {
    intl: 'en-GB', head: 'Your shifts changed', there: 'there',
    hi: (n: string) => `Hi ${n},`,
    intro: (week: string) => `Your manager changed your shifts for the week of <strong>${week}</strong>. Shifts not listed here stay the same.`,
    added: 'New', moved: 'Changed', removed: 'Removed', was: (time: string) => `was ${time}`,
    cta: 'See my shifts',
    footer: (o: string) => `You’re receiving this because you work at ${o} and your shifts changed on ShiftSync.`,
  },
  'fr-CA': {
    intl: 'fr-CA', head: 'Vos quarts ont changé', there: '',
    hi: (n: string) => `Bonjour ${n},`,
    intro: (week: string) => `Votre gestionnaire a modifié vos quarts pour la semaine du <strong>${week}</strong>. Les quarts qui ne sont pas dans cette liste restent les mêmes.`,
    added: 'Nouveau', moved: 'Modifié', removed: 'Retiré', was: (time: string) => `avant\u00a0: ${time}`,
    cta: 'Voir mes quarts',
    footer: (o: string) => `Vous recevez ce courriel parce que vous travaillez chez ${o} et que vos quarts ont changé sur ShiftSync.`,
  },
}

const COLOURS = {
  added: { bg: '#E4F3E6', fg: '#2E7D4F' },
  moved: { bg: '#FFF0E3', fg: '#8A3D00' },
  removed: { bg: '#FDE8E4', fg: '#B3362B' },
}

const utc = (iso: string) => new Date(iso + 'T00:00:00Z')
function fmtDay(iso: string, lang: Lang) {
  return utc(iso).toLocaleDateString(TEXT[lang].intl, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
function fmtWeek(from: string, to: string, lang: Lang) {
  const f = (iso: string) => utc(iso).toLocaleDateString(TEXT[lang].intl, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}–${f(to)}` : `${f(from)} – ${f(to)}`
}
/** Same short times as the app: "8:30–14" or "8h30–14h". */
function fmtTimes(start: string, end: string, lang: Lang) {
  const f = (v: string) => {
    const [h, m] = v.split(':')
    if (lang === 'fr-CA') return `${Number(h)}h${m === '00' ? '' : m}`
    return m === '00' ? String(Number(h)) : `${Number(h)}:${m}`
  }
  return `${f(start)}–${f(end)}`
}

export function buildChangeEmail(o: {
  name: string; orgName: string; weekStart: string; weekEnd: string; changes: Change[]; appUrl: string; lang: Lang
}): { subject: string; html: string } {
  const tx = TEXT[o.lang]
  const week = fmtWeek(o.weekStart, o.weekEnd, o.lang)
  const firstName = (o.name || tx.there).split(' ')[0]
  const rows = o.changes.map(c => {
    const col = COLOURS[c.type]
    const times = fmtTimes(c.start, c.end, o.lang)
    return `<tr>
      <td style="width:1%;padding:12px 14px 12px 0;border-top:1.5px solid #EBE3D6;vertical-align:top;white-space:nowrap"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${col.bg};color:${col.fg};font-size:12.5px;font-weight:700">${tx[c.type]}</span></td>
      <td style="padding:12px 0;border-top:1.5px solid #EBE3D6;font-size:15px;line-height:1.45">${esc(fmtDay(c.date, o.lang))}<br><strong style="${c.type === 'removed' ? 'text-decoration:line-through;color:#5E5368' : ''}">${esc(times)}</strong>${c.was ? ` <span style="color:#5E5368">(${esc(tx.was(fmtTimes(c.was.start, c.was.end, o.lang)))})</span>` : ''}</td>
    </tr>`
  }).join('')
  const html = `<!doctype html>
<html lang="${o.lang}"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFFBF6;margin:0;padding:24px;color:#2A1F33">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:32px;border:1.5px solid #EBE3D6">
  <div style="font-size:14px;font-weight:600;color:#5E5368;margin-bottom:4px">${esc(o.orgName)}</div>
  <h1 style="margin:0 0 20px 0;font-size:24px;font-weight:700">${tx.head}</h1>
  <p style="font-size:15px;margin:0 0 12px;line-height:1.5">${tx.hi(esc(firstName)).replace(' ,', ',')}</p>
  <p style="font-size:15px;margin:0 0 20px;line-height:1.5;color:#5E5368">${tx.intro(esc(week)).replace('.</strong>.', '.</strong>')}</p>
  <table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:24px">${rows}</table>
  <div style="text-align:center">
    <a href="${esc(o.appUrl)}/shifts/${esc(o.weekStart)}" style="display:inline-block;background:#FF8A3D;color:#2A1F33;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:700;font-size:15px">${tx.cta}</a>
  </div>
  <div style="font-size:12px;color:#6F6578;margin-top:28px;text-align:center">${tx.footer(esc(o.orgName))}</div>
</div>
</body></html>`
  return { subject: `${tx.head}${o.lang === 'fr-CA' ? '\u00a0' : ''}: ${week} · ${o.orgName}`, html }
}
