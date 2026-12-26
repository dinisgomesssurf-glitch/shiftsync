import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { buildHtml, TEXT, type Lang } from "./email.ts"

// Reminds people who haven't said when they can work.
// Called by the app: POST { organization_id, week_start?, lang? }.
// week_start (a Monday) also counts people who answered for just that week.
// lang is 'en' (default) or 'fr-CA': the language the manager uses in the app.
// Only a manager of that business can trigger it. It works out who is missing
// itself, and nobody gets it more than once a day (Resend ignores a repeated
// Idempotency-Key for 24 hours). Replies carry counts, never email addresses.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: { organization_id?: string; week_start?: string; lang?: string }
  try { body = await req.json() } catch { return json({ error: 'invalid JSON' }, 400) }
  const org = body.organization_id
  if (!org) return json({ error: 'organization_id required' }, 400)
  const lang: Lang = body.lang === 'fr-CA' ? 'fr-CA' : 'en'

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
  const { data: mem } = await admin.from('organization_members')
    .select('role, organizations:organization_id(name)').eq('organization_id', org).eq('user_id', caller.id).maybeSingle()
  if (!mem || mem.role !== 'admin') return json({ error: 'not authorized' }, 403)

  const [people, usual, week] = await Promise.all([
    admin.rpc('get_org_member_emails', { org }),
    admin.from('availability_default').select('user_id').eq('organization_id', org),
    body.week_start ? admin.from('availability').select('user_id').eq('organization_id', org).eq('week_start', body.week_start) : Promise.resolve({ data: [], error: null }),
  ])
  const failed = people.error || usual.error || week.error
  if (failed) { console.error(failed); return json({ error: 'could not load the team' }, 500) }
  const answered = new Set([...(usual.data || []), ...(week.data || [])].map((r: { user_id: string }) => r.user_id))
  const missing = (people.data || []).filter((p: { user_id: string; email: string }) => p.email && p.user_id !== caller.id && !answered.has(p.user_id))

  if (!RESEND_API_KEY) return json({ sent: 0, missing: missing.length, skipped: 'no_resend_key' })

  // deno-lint-ignore no-explicit-any
  const orgName = (mem as any).organizations?.name || 'ShiftSync'
  const today = new Date().toISOString().slice(0, 10)
  let sent = 0
  for (const p of missing) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Idempotency-Key': `availability/${org}/${p.user_id}/${today}`,
      },
      body: JSON.stringify({ from: RESEND_FROM, to: [p.email], subject: TEXT[lang].subject(orgName), html: buildHtml({ name: p.name, orgName, appUrl: APP_URL, lang }) }),
    }).catch(() => null)
    if (r?.ok) sent++
    else {
      const problem = r ? await r.text() : 'no answer'
      // Reminded earlier today in the other language: they have it, so count it.
      if (r?.status === 409 && problem.includes('invalid_idempotent_request')) sent++
      else console.error('reminder failed', r?.status, problem)
    }
    await new Promise(done => setTimeout(done, 120)) // stay under Resend's requests-per-second limit
  }
  return json({ sent, missing: missing.length })
})
