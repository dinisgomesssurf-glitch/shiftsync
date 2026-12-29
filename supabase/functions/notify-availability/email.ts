// The "when can you work?" reminder: words and layout, no network calls, so
// tests can render it. Colours follow src/styles.css.

export type Lang = 'en' | 'fr-CA'
const NB = '\u00a0'
// Email text per language. Keep in step with the app's wording (src/i18n).
export const TEXT = {
  en: {
    subject: (org: string) => `When can you work? · ${org}`,
    head: 'When can you work?',
    hi: (n: string) => (n ? `Hi ${n},` : 'Hi,'),
    body: 'Your manager is planning the schedule and doesn’t know yet when you’re free. Set your usual week once and it repeats until you change it. It takes about a minute.',
    cta: 'Say when I can work',
    footer: (o: string) => `You’re receiving this because you’re on the team at ${o} on ShiftSync.`,
  },
  'fr-CA': {
    subject: (org: string) => `Quand pouvez-vous travailler? · ${org}`,
    head: 'Quand pouvez-vous travailler?',
    hi: (n: string) => (n ? `Bonjour ${n},` : 'Bonjour,'),
    body: `Votre gestionnaire prépare l’horaire et ne connaît pas encore vos disponibilités. Indiquez votre semaine habituelle une seule fois${NB}: elle se répète jusqu’à ce que vous la changiez. Cela prend environ une minute.`,
    cta: 'Indiquer mes disponibilités',
    footer: (o: string) => `Vous recevez ce courriel parce que vous faites partie de l’équipe de ${o} sur ShiftSync.`,
  },
}

export function esc(s: string) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

export function buildHtml(o: { name: string; orgName: string; appUrl: string; lang: Lang }) {
  const tx = TEXT[o.lang]
  return `<!doctype html>
<html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFFBF6;margin:0;padding:24px 12px;color:#2A1F33">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:18px;padding:28px 24px;border:1.5px solid #EBE3D6">
  <div style="font-size:14px;font-weight:600;color:#5E5368;margin-bottom:4px">${esc(o.orgName)}</div>
  <h1 style="margin:0 0 18px;font-size:25px;line-height:1.2;font-weight:700">${tx.head}</h1>
  <p style="font-size:15px;margin:0 0 6px;line-height:1.5">${tx.hi(esc((o.name || '').trim().split(/\s+/)[0]))}</p>
  <p style="font-size:15px;margin:0 0 24px;line-height:1.5">${tx.body}</p>
  <div style="text-align:center;margin:0 0 28px">
    <a href="${esc(o.appUrl)}/availability" style="display:inline-block;background:#FF8A3D;color:#2A1F33;text-decoration:none;padding:13px 28px;border-radius:999px;font-weight:700;font-size:16px">${tx.cta}</a>
  </div>
  <div style="font-size:12px;line-height:1.5;color:#756B7E;text-align:center">${tx.footer(esc(o.orgName))}</div>
</div>
</body></html>`
}
