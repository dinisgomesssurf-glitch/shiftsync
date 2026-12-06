import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

// Emails the person who asked for time off when a manager approves or declines it.
// Called by the app right after the decision: POST { time_off_id }.
// Only a manager of that business can trigger it, and only for a request decided
// in the last 15 minutes, so it can't be used to send old or repeated emails.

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

function fmtRange(start: string, end: string) {
  const f = (iso: string) => new Date(iso + 'T00:00:00Z')
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  return start === end ? f(start) : `${f(start)} – ${f(end)}`
}

function buildHtml(o: { firstName: string; orgName: string; range: string; approved: boolean; appUrl: string }) {
  const headline = o.approved ? 'Time off approved' : 'Time off declined'
  const body = o.approved
    ? `Your manager approved your time off for <strong>${esc(o.range)}</strong>. You won’t be put on shifts those days.`
    : `Your manager declined your time off for <strong>${esc(o.range)}</strong>. You could be put on shifts those days. If you have questions, talk to your manager.`
  const accent = o.approved ? '#2E7D4F' : '#B3362B'
  return `<!doctype html>
<html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FFFBF6;margin:0;padding:24px;color:#2A1F33">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:32px;border:1.5px solid #EBE3D6">
  <div style="font-size:12px;font-weight:700;color:${accent};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">${headline}</div>
  <h1 style="margin:0 0 20px 0;font-size:24px;font-weight:700">${esc(o.orgName)}</h1>
  <p style="font-size:15px;margin:0 0 12px;line-height:1.5">Hi ${esc(o.firstName)},</p>
  <p style="font-size:15px;margin:0 0 24px;line-height:1.5;color:#5E5368">${body}</p>
  <div style="text-align:center">
    <a href="${esc(o.appUrl)}/time-off" style="display:inline-block;background:#FF8A3D;color:#2A1F33;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:700;font-size:15px">See your time off</a>
  </div>
  <div style="font-size:12px;color:#8E8496;margin-top:28px;text-align:center">You’re receiving this because you asked for time off at ${esc(o.orgName)} on ShiftSync.</div>
</div>
</body></html>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { time_off_id?: string }
  try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }
  if (!body.time_off_id) return json({ error: 'time_off_id required' }, 400)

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
  const caller = userResult?.user
  if (!caller) return json({ error: 'invalid auth' }, 401)

  const admin = createClient(SUPA_URL, SUPA_SERVICE_ROLE, { auth: { persistSession: false } })
  const { data: t, error } = await admin.from('time_off')
    .select('id, organization_id, user_id, start_date, end_date, status, decided_at, organizations:organization_id(name), profiles:user_id(name)')
    .eq('id', body.time_off_id).single()
  if (error || !t) return json({ error: 'request not found' }, 404)

  const { data: mem } = await admin.from('organization_members')
    .select('role').eq('organization_id', t.organization_id).eq('user_id', caller.id).maybeSingle()
  if (!mem || mem.role !== 'admin') return json({ error: 'not authorized' }, 403)

  if (t.status !== 'approved' && t.status !== 'rejected') return json({ sent: 0, skipped: 'not_decided' })
  if (!t.decided_at || Date.now() - new Date(t.decided_at).getTime() > 15 * 60_000) return json({ sent: 0, skipped: 'too_old' })
  if (t.user_id === caller.id) return json({ sent: 0, skipped: 'own_request' }) // a manager deciding their own request

  const { data: target } = await admin.auth.admin.getUserById(t.user_id)
  const email = target?.user?.email
  if (!email) return json({ sent: 0, skipped: 'no_email' })

  if (!RESEND_API_KEY) return json({ sent: 0, skipped: 'no_resend_key' })

  // deno-lint-ignore no-explicit-any
  const row = t as any
  const orgName = row.organizations?.name || 'your business'
  const firstName = (row.profiles?.name || 'there').split(' ')[0]
  const approved = t.status === 'approved'
  const range = fmtRange(t.start_date, t.end_date)
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}` },
    body: JSON.stringify({
      from: RESEND_FROM, to: [email],
      subject: `${approved ? 'Time off approved' : 'Time off declined'}: ${range} · ${orgName}`,
      html: buildHtml({ firstName, orgName, range, approved, appUrl: APP_URL }),
    }),
  })
  if (!r.ok) return json({ sent: 0, error: `email failed (${r.status})` }, 502)
  return json({ sent: 1 })
})
