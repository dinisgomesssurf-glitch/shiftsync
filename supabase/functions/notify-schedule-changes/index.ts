import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { shiftChanges, type ShiftLike } from './changes.ts'
import { buildChangeEmail, type Lang } from './email.ts'

// Emails people whose shifts changed after the week was published, and only them.
// Called when a manager presses "Send update": POST { schedule_id, lang? }.
// What people were last told is in schedule_sent. Once someone has been emailed,
// their part of it is brought up to date, so sending twice emails nobody twice.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

/** Today's date where the business is, as YYYY-MM-DD. */
function todayIn(timezone: string) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
  catch { return new Date().toISOString().slice(0, 10) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { schedule_id?: number; lang?: string }
  try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }
  if (!body.schedule_id) return json({ error: 'schedule_id required' }, 400)
  const lang: Lang = body.lang === 'fr-CA' ? 'fr-CA' : 'en'

  const SUPA_URL = Deno.env.get('SUPABASE_URL')!
  const SUPA_ANON = Deno.env.get('SUPABASE_ANON_KEY')!
  const SUPA_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
  const RESEND_FROM = Deno.env.get('RESEND_FROM') || 'ShiftSync <onboarding@resend.dev>'
  const APP_URL = (Deno.env.get('APP_URL') || 'https://shiftsync-swart.vercel.app').replace(/\/$/, '')

  // Only a manager of this business may send it.
  const auth = req.headers.get('authorization')
  if (!auth) return json({ error: 'auth required' }, 401)
  const userClient = createClient(SUPA_URL, SUPA_ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: userResult } = await userClient.auth.getUser()
  const caller = userResult?.user
  if (!caller) return json({ error: 'invalid auth' }, 401)

  const admin = createClient(SUPA_URL, SUPA_SERVICE_ROLE, { auth: { persistSession: false } })
  const { data: schedule, error } = await admin.from('schedules')
    .select('id, organization_id, period_start, period_end, published, organizations:organization_id(name, timezone)')
    .eq('id', body.schedule_id).single()
  if (error || !schedule) return json({ error: 'schedule not found' }, 404)
  const { data: mem } = await admin.from('organization_members')
    .select('role').eq('organization_id', schedule.organization_id).eq('user_id', caller.id).maybeSingle()
  if (!mem || mem.role !== 'admin') return json({ error: 'not authorized' }, 403)
  if (!schedule.published) return json({ sent: 0, failed: 0, skipped: 'not_published' })

  const [{ data: told, error: toldErr }, { data: current, error: curErr }, { data: members, error: memErr }] = await Promise.all([
    admin.from('schedule_sent').select('shifts').eq('schedule_id', schedule.id).maybeSingle(),
    admin.from('shifts').select('user_id, date, start_time, end_time').eq('schedule_id', schedule.id),
    admin.rpc('get_org_member_emails', { org: schedule.organization_id }),
  ])
  if (toldErr || curErr || memErr) return json({ error: 'could not load the week' }, 500)
  if (!told) return json({ sent: 0, failed: 0, skipped: 'nothing_to_compare' })
  if (!RESEND_API_KEY) return json({ sent: 0, failed: 0, skipped: 'no_resend_key' })

  // deno-lint-ignore no-explicit-any
  const org = (schedule as any).organizations
  const before = (told.shifts || []) as ShiftLike[]
  const now = (current || []) as ShiftLike[]
  // deno-lint-ignore no-explicit-any
  const byId = new Map((members || []).map((m: any) => [m.user_id, m]))
  const people = shiftChanges(before, now, todayIn(org?.timezone || 'Europe/Lisbon'))

  // One email per person, sent together: one request each would hit Resend's limit.
  const failed = new Set<string>()
  const mails: { userId: string; mail: { from: string; to: string[]; subject: string; html: string } }[] = []
  for (const { userId, changes } of people) {
    if (userId === caller.id) continue // they made the change
    // deno-lint-ignore no-explicit-any
    const m = byId.get(userId) as any
    if (!m) continue // left the business
    if (!m.email) { failed.add(userId); continue }
    const { subject, html } = buildChangeEmail({
      name: m.name, orgName: org?.name || 'ShiftSync', weekStart: schedule.period_start, weekEnd: schedule.period_end, changes, appUrl: APP_URL, lang,
    })
    mails.push({ userId, mail: { from: RESEND_FROM, to: [m.email], subject, html } })
  }
  for (let i = 0; i < mails.length; i += 100) {
    const part = mails.slice(i, i + 100)
    try {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        // Permissive: one bad address doesn't stop everyone else's email.
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}`, 'x-batch-validation': 'permissive' },
        body: JSON.stringify(part.map(x => x.mail)),
      })
      const res = await r.json().catch(() => null)
      const bad: { index: number }[] = res?.errors || []
      if (!r.ok && !Array.isArray(res?.data)) part.forEach(x => failed.add(x.userId))
      else bad.forEach(e => { if (part[e.index]) failed.add(part[e.index].userId) })
    } catch { part.forEach(x => failed.add(x.userId)) }
  }
  const sent = mails.filter(x => !failed.has(x.userId)).length

  // People we couldn't reach keep their old entry, so they stay on the manager's list.
  const shifts = [
    ...now.filter(s => !s.user_id || !failed.has(s.user_id)),
    ...before.filter(s => s.user_id && failed.has(s.user_id)),
  ]
  const { error: saveErr } = await admin.from('schedule_sent')
    .update({ shifts, sent_at: new Date().toISOString() }).eq('schedule_id', schedule.id)
  if (saveErr) console.error('schedule_sent not updated', saveErr.message)

  return json({ sent, failed: failed.size })
})
