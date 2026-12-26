import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

// Emails about shift swaps. Called by the app right after each step:
// POST { swap_id, lang? }. What to send, and to whom, follows from where the
// offer stands in the database, never from what the caller says:
//   open               → colleagues who aren't working or off then
//   taken              → managers, who have to answer
//   approved, declined → the two people
//   cancelled          → the colleague who had said yes
// Only the person who did the last step can trigger it, within 15 minutes, and
// each email goes out once (shift_swaps.emailed), so it can't be used to spam.
// lang is 'en' (default) or 'fr-CA': the language that person uses in the app.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

function esc(s: string) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

type Lang = 'en' | 'fr-CA'
type Mail = { head: string; body: string; cta: string }
// Email text per language. Keep in step with the app's wording (src/i18n).
// f = who gives the shift away, t = who takes it, w = when. All already escaped.
const TEXT = {
  en: {
    intl: 'en-GB', hi: (n: string) => `Hi ${n},`, there: 'there', yourBusiness: 'your business', someone: 'A colleague', sep: ': ',
    footer: (o: string) => `You’re receiving this because you’re on the team at ${o} on ShiftSync.`,
    open: (f: string, _t: string, w: string): Mail => ({ head: 'Shift on offer', body: `${f} is offering their shift on <strong>${w}</strong>. If you can work it, take it in ShiftSync. Your manager then approves.`, cta: 'See the shift' }),
    taken: (f: string, t: string, w: string): Mail => ({ head: 'Swap to approve', body: `${t} can take ${f}’s shift on <strong>${w}</strong>. The schedule only changes when you approve.`, cta: 'Approve or decline' }),
    approvedFrom: (_f: string, t: string, w: string): Mail => ({ head: 'Swap approved', body: `${t} now works your shift on <strong>${w}</strong>. You don’t have to be there.`, cta: 'See your shifts' }),
    approvedTo: (f: string, _t: string, w: string): Mail => ({ head: 'Swap approved', body: `You’re now working <strong>${w}</strong>, instead of ${f}.`, cta: 'See your shifts' }),
    declinedFrom: (_f: string, _t: string, w: string): Mail => ({ head: 'Swap declined', body: `Your manager said no to swapping your shift on <strong>${w}</strong>. It’s still your shift. If you have questions, talk to your manager.`, cta: 'See your shifts' }),
    declinedTo: (f: string, _t: string, w: string): Mail => ({ head: 'Swap declined', body: `Your manager said no to you taking ${f}’s shift on <strong>${w}</strong>. You don’t have to work it.`, cta: 'See your shifts' }),
    cancelled: (f: string, _t: string, w: string): Mail => ({ head: 'Shift no longer on offer', body: `${f} is keeping the shift on <strong>${w}</strong>. You don’t have to work it. Thanks for offering.`, cta: 'See your shifts' }),
  },
  'fr-CA': {
    intl: 'fr-CA', hi: (n: string) => `Bonjour ${n},`, there: '', yourBusiness: 'votre commerce', someone: 'Un·e collègue', sep: '\u00a0: ',
    footer: (o: string) => `Vous recevez ce courriel parce que vous faites partie de l’équipe de ${o} sur ShiftSync.`,
    open: (f: string, _t: string, w: string): Mail => ({ head: 'Quart offert', body: `${f} offre son quart du <strong>${w}</strong>. Si vous pouvez le faire, prenez-le dans ShiftSync. Votre gestionnaire approuvera ensuite.`, cta: 'Voir le quart' }),
    taken: (f: string, t: string, w: string): Mail => ({ head: 'Échange à approuver', body: `${t} peut remplacer ${f} le <strong>${w}</strong>. L’horaire ne change que lorsque vous approuvez.`, cta: 'Approuver ou refuser' }),
    approvedFrom: (_f: string, t: string, w: string): Mail => ({ head: 'Échange approuvé', body: `${t} fera votre quart du <strong>${w}</strong>. Vous n’avez pas à être là.`, cta: 'Voir vos quarts' }),
    approvedTo: (f: string, _t: string, w: string): Mail => ({ head: 'Échange approuvé', body: `Vous travaillez maintenant le <strong>${w}</strong>. Vous remplacez ${f}.`, cta: 'Voir vos quarts' }),
    declinedFrom: (_f: string, _t: string, w: string): Mail => ({ head: 'Échange refusé', body: `Votre gestionnaire a refusé l’échange de votre quart du <strong>${w}</strong>. C’est encore votre quart. Si vous avez des questions, parlez-en à votre gestionnaire.`, cta: 'Voir vos quarts' }),
    declinedTo: (f: string, _t: string, w: string): Mail => ({ head: 'Échange refusé', body: `Votre gestionnaire a refusé que vous remplaciez ${f} le <strong>${w}</strong>. Vous n’avez pas à travailler ce quart.`, cta: 'Voir vos quarts' }),
    cancelled: (f: string, _t: string, w: string): Mail => ({ head: 'Quart plus offert', body: `${f} garde son quart du <strong>${w}</strong>. Vous n’avez pas à le faire. Merci de l’avoir proposé.`, cta: 'Voir vos quarts' }),
  },
}

function fmtWhen(date: string, start: string, end: string, lang: Lang) {
  const day = new Date(date + 'T00:00:00Z').toLocaleDateString(TEXT[lang].intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const time = (s: string) => lang === 'fr-CA' ? s.replace(/^0/, '').replace(':00', 'h').replace(':', 'h') : s
  return `${day}, ${time(start)}–${time(end)}`
}

function buildHtml(o: { firstName: string; orgName: string; mail: Mail; link: string; lang: Lang; accent: string }) {
  const tx = TEXT[o.lang]
  return `<!doctype html>
<html lang="${o.lang}"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFFBF6;margin:0;padding:24px;color:#2A1F33">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:32px;border:1.5px solid #EBE3D6">
  <div style="font-size:12px;font-weight:700;color:${o.accent};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">${o.mail.head}</div>
  <h1 style="margin:0 0 20px 0;font-size:24px;font-weight:700">${esc(o.orgName)}</h1>
  <p style="font-size:15px;margin:0 0 12px;line-height:1.5">${tx.hi(esc(o.firstName)).replace(' ,', ',')}</p>
  <p style="font-size:15px;margin:0 0 24px;line-height:1.5;color:#5E5368">${o.mail.body}</p>
  <div style="text-align:center">
    <a href="${esc(o.link)}" style="display:inline-block;background:#FF8A3D;color:#2A1F33;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:700;font-size:15px">${o.mail.cta}</a>
  </div>
  <div style="font-size:12px;color:#8E8496;margin-top:28px;text-align:center">${tx.footer(esc(o.orgName))}</div>
</div>
</body></html>`
}

// Minutes since 1970 at which a shift starts and ends (an end at or before the start is the next day).
function span(s: { date: string; start_time: string; end_time: string }) {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const day = Date.parse(s.date + 'T00:00:00Z') / 60_000, a = m(s.start_time), b = m(s.end_time)
  return [day + a, day + b + (b <= a ? 1440 : 0)]
}
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { swap_id?: string; lang?: string }
  try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }
  if (!body.swap_id) return json({ error: 'swap_id required' }, 400)

  const SUPA_URL = Deno.env.get('SUPABASE_URL')!
  const SUPA_ANON = Deno.env.get('SUPABASE_ANON_KEY')!
  const SUPA_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
  const RESEND_FROM = Deno.env.get('RESEND_FROM') || 'ShiftSync <onboarding@resend.dev>'
  const APP_URL = (Deno.env.get('APP_URL') || 'https://shiftsync-swart.vercel.app').replace(/\/$/, '')

  const auth = req.headers.get('authorization')
  if (!auth) return json({ error: 'auth required' }, 401)
  const userClient = createClient(SUPA_URL, SUPA_ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: userResult } = await userClient.auth.getUser()
  const caller = userResult?.user?.id
  if (!caller) return json({ error: 'invalid auth' }, 401)

  const admin = createClient(SUPA_URL, SUPA_SERVICE_ROLE, { auth: { persistSession: false } })
  const { data: w } = await admin.from('shift_swaps').select('*, organizations:organization_id(name)').eq('id', body.swap_id).maybeSingle()
  const { data: team } = w
    ? await admin.from('organization_members').select('user_id, role').eq('organization_id', w.organization_id)
    : { data: null }
  const me = team?.find(m => m.user_id === caller)
  if (!w || !me) return json({ error: 'offer not found' }, 404)

  // Did this person do the last step?
  const decided = w.status === 'approved' || w.status === 'declined'
  const actor = w.status === 'taken' ? w.to_user : decided ? w.decided_by : w.from_user
  if (caller !== actor) return json({ error: 'not authorized' }, 403)
  if (Date.now() - new Date(w.updated_at).getTime() > 15 * 60_000) return json({ sent: 0, skipped: 'too_old' })
  if (w.status === 'cancelled' && !w.to_user) return json({ sent: 0, skipped: 'nobody_to_tell' })
  if (!RESEND_API_KEY) return json({ sent: 0, skipped: 'no_resend_key' })

  // Offering, withdrawing and offering the same shift again shouldn't email everyone again.
  const event = w.status === 'taken' ? `taken:${w.to_user}` : w.status
  if (event === 'open') {
    const { count } = await admin.from('shift_swaps').select('id', { count: 'exact', head: true })
      .eq('schedule_id', w.schedule_id).eq('from_user', w.from_user).eq('date', w.date).eq('start_time', w.start_time)
      .contains('emailed', ['open']).gt('created_at', new Date(Date.now() - 86_400_000).toISOString())
    if (count) return json({ sent: 0, skipped: 'already_sent' })
  }
  // Claim the event first, so two calls at once can't both send it.
  const { data: claimed } = await admin.from('shift_swaps').update({ emailed: [...w.emailed, event] })
    .eq('id', w.id).eq('status', w.status).not('emailed', 'cs', `{"${event}"}`).select('id')
  if (!claimed?.length) return json({ sent: 0, skipped: 'already_sent' })

  // ── Who hears about it ──
  let to: string[]
  if (w.status === 'open') {
    const [{ data: shifts }, { data: off }] = await Promise.all([
      admin.from('shifts').select('user_id, date, start_time, end_time, schedules!inner(organization_id, published)')
        .eq('schedules.organization_id', w.organization_id).eq('schedules.published', true)
        .gte('date', addDays(w.date, -1)).lte('date', addDays(w.date, 1)),
      admin.from('time_off').select('*').eq('organization_id', w.organization_id).neq('status', 'rejected')
        .lte('start_date', w.date).gte('end_date', w.date),
    ])
    const [a, b] = span(w)
    const overlaps = (s: { date: string; start_time: string; end_time: string }) => { const [c, d] = span(s); return c < b && a < d }
    const busy = new Set([
      ...(shifts || []).filter(overlaps).map(s => s.user_id),
      // Time off can be for part of one day; then only those hours count.
      ...(off || []).filter(r => !r.start_time || overlaps({ ...r, date: r.start_date })).map(r => r.user_id),
    ])
    to = (team || []).map(m => m.user_id).filter(id => !busy.has(id))
  } else if (w.status === 'taken') to = (team || []).filter(m => m.role === 'admin').map(m => m.user_id)
  else if (w.status === 'cancelled') to = [w.to_user]
  else to = [w.from_user, w.to_user]
  to = to.filter(id => id && id !== caller)

  // ── Write and send ──
  const { data: people, error: peopleErr } = await admin.rpc('get_org_member_emails', { org: w.organization_id })
  if (peopleErr) return json({ error: 'could not load members' }, 500)
  const lang: Lang = body.lang === 'fr-CA' ? 'fr-CA' : 'en'
  const tx = TEXT[lang]
  // deno-lint-ignore no-explicit-any
  const person = (id: string) => (people || []).find((p: any) => p.user_id === id)
  const name = (id: string) => esc(person(id)?.name?.split(' ')[0] || tx.someone)
  const when = fmtWhen(w.date, w.start_time, w.end_time, lang)
  const orgName = w.organizations?.name || tx.yourBusiness
  const mails = to.filter(id => person(id)?.email).map(id => {
    const key = decided ? `${w.status}${id === w.from_user ? 'From' : 'To'}` : w.status
    const mail = tx[key as 'open' | 'taken' | 'approvedFrom'](name(w.from_user), name(w.to_user), when)
    const accent = w.status === 'approved' ? '#2E7D4F' : w.status === 'declined' ? '#B3362B' : '#8A3D00'
    const link = `${APP_URL}/${w.status === 'open' || w.status === 'taken' ? 'swaps' : 'shifts'}`
    return {
      from: RESEND_FROM, to: [person(id).email],
      subject: `${mail.head}${tx.sep}${when} · ${orgName}`,
      html: buildHtml({ firstName: person(id).name?.split(' ')[0] || tx.there, orgName, mail, link, lang, accent }),
    }
  })
  if (!mails.length) return json({ sent: 0, skipped: 'nobody_to_tell' })
  // One call with one email per person: nobody sees anyone else's address.
  const r = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}` },
    body: JSON.stringify(mails.slice(0, 100)),
  })
  if (!r.ok) return json({ sent: 0, error: `email failed (${r.status})` }, 502)
  return json({ sent: Math.min(mails.length, 100) })
})
