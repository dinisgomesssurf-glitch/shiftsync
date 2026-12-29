import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

import { buildHtml, TEXT, weekRange, type Lang, type Shift } from "./email.ts"

// Emails the team their week when a manager publishes it, or sends it again.
// Called by the app: POST { schedule_id, change_type?: 'published' | 'updated', lang? }.
// lang is 'en' (default) or 'fr-CA': the language the manager uses in the app.
// Only a manager of that business can trigger it, and only for a published week.
// Replies carry counts, never the team's email addresses.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

type Mail = { from: string; to: string[]; subject: string; html: string }

/** Sends in batches (Resend limits requests per second). If a batch is refused, one bad address may be why: send those one by one. */
async function sendAll(key: string, mails: Mail[]) {
  const post = (path: string, body: unknown) => fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify(body),
  }).catch(() => null)
  let sent = 0
  for (let i = 0; i < mails.length; i += 100) {
    const batch = mails.slice(i, i + 100)
    const r = await post('/emails/batch', batch)
    if (r?.ok) { sent += batch.length; continue }
    console.error('batch refused', r?.status, r ? await r.text() : 'no answer')
    if (!r || r.status === 429 || r.status >= 500) continue // out of quota or Resend is down: trying again won't help
    for (const m of batch) {
      const one = await post('/emails', m)
      if (one?.ok) sent++
      await new Promise(done => setTimeout(done, 120))
    }
  }
  return sent
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST')   return json({ error: 'POST only' }, 405)

  let body: { schedule_id?: number; change_type?: 'published' | 'updated'; lang?: string }
  try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }

  const schedule_id = body.schedule_id
  const change_type = body.change_type === 'updated' ? 'updated' : 'published'
  const lang: Lang = body.lang === 'fr-CA' ? 'fr-CA' : 'en'
  if (!schedule_id) return json({ error: 'schedule_id required' }, 400)

  const SUPA_URL          = Deno.env.get('SUPABASE_URL')!
  const SUPA_ANON         = Deno.env.get('SUPABASE_ANON_KEY')!
  const SUPA_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const RESEND_API_KEY    = Deno.env.get('RESEND_API_KEY')
  const RESEND_FROM       = Deno.env.get('RESEND_FROM') || 'ShiftSync <onboarding@resend.dev>'
  const APP_URL           = (Deno.env.get('APP_URL') || 'https://shiftsync-swart.vercel.app').replace(/\/$/, '')

  // Auth: caller must be admin of the schedule’s org.
  const auth = req.headers.get('authorization')
  if (!auth) return json({ error: 'auth required' }, 401)
  const userClient = createClient(SUPA_URL, SUPA_ANON, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  })
  const { data: userResult } = await userClient.auth.getUser()
  const user = userResult?.user
  if (!user) return json({ error: 'invalid auth' }, 401)

  const admin = createClient(SUPA_URL, SUPA_SERVICE_ROLE, { auth: { persistSession: false } })

  const { data: sched, error: schErr } = await admin.from('schedules')
    .select('id, organization_id, period_start, period_end, published, last_notified_at, organizations:organization_id(name, staff_see_team)')
    .eq('id', schedule_id).single()
  if (schErr || !sched) return json({ error: 'schedule not found' }, 404)

  const { data: mem } = await admin.from('organization_members')
    .select('role').eq('organization_id', sched.organization_id).eq('user_id', user.id).maybeSingle()
  if (!mem || mem.role !== 'admin') return json({ error: 'not authorized' }, 403)

  if (!sched.published) return json({ sent: 0, skipped: 'not_published' })

  // Don't flood inboxes: wait a minute after publishing, ten before sending the same week again.
  if (sched.last_notified_at) {
    const wait = change_type === 'updated' ? 10 * 60_000 : 60_000
    if (Date.now() - new Date(sched.last_notified_at).getTime() < wait) return json({ sent: 0, skipped: 'debounce' })
  }

  const { data: members, error: memErr } = await admin.rpc('get_org_member_emails', { org: sched.organization_id })
  if (memErr) { console.error(memErr); return json({ error: 'could not load members' }, 500) }
  const { data: roles } = await admin.from('organization_members').select('user_id, role').eq('organization_id', sched.organization_id)
  const managers = new Set((roles || []).filter(r => r.role === 'admin').map(r => r.user_id))

  const { data: rows } = await admin.from('shifts')
    .select('user_id, person_name, day_index, start_time, end_time, break_minutes, profiles:user_id(name)')
    .eq('schedule_id', schedule_id)
  // deno-lint-ignore no-explicit-any
  const shifts: Shift[] = (rows || []).map((s: any) => ({
    user_id: s.user_id, name: s.person_name || s.profiles?.name || '', day_index: s.day_index,
    start_time: s.start_time, end_time: s.end_time, break_minutes: s.break_minutes || 0,
  }))

  if (!RESEND_API_KEY) return json({ sent: 0, skipped: 'no_resend_key' })

  // deno-lint-ignore no-explicit-any
  const org = sched.organizations as any
  const update = change_type === 'updated'
  const subject = TEXT[lang].subject(weekRange(sched.period_start, sched.period_end, lang), org.name, update)
  // deno-lint-ignore no-explicit-any
  const mails = (members || []).filter((m: any) => m.email).map((m: any) => ({
    from: RESEND_FROM, to: [m.email], subject,
    html: buildHtml({
      userId: m.user_id, name: m.name, orgName: org.name, start: sched.period_start, end: sched.period_end, shifts,
      showTeam: org.staff_see_team !== false || managers.has(m.user_id), appUrl: APP_URL, update, lang,
    }),
  }))
  const sent = await sendAll(RESEND_API_KEY, mails)
  if (sent) await admin.from('schedules').update({ last_notified_at: new Date().toISOString() }).eq('id', schedule_id)

  return json({ sent, failed: mails.length - sent })
})
