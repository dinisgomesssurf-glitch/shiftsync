// The address calendar apps read: /calendar/<token>.ics (see vercel.json).
// The token is the key. The database function calendar_feed() decides what it opens:
// only that person's own published shifts. This runs on Vercel, not in the browser.
import { shiftsCalendar } from '../src/lib/ics.js'

const say = (text, status, headers) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers } })

// VITE_… are the same public address and key the app itself uses. If they aren't set
// in Vercel, they come from the committed .env file (included through vercel.json).
function settings() {
  if (!process.env.VITE_SUPABASE_URL) try { process.loadEnvFile('.env') } catch { /* handled below */ }
  return { url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY }
}

export async function GET(request) {
  const here = new URL(request.url)
  const token = (here.searchParams.get('token') || '').replace(/\.ics$/, '')
  if (!/^[0-9a-f]{64}$/.test(token)) return say('This calendar link does not work. Make a new one in ShiftSync, under My shifts.', 404)

  // When something is wrong on our side, say so with an error: an empty calendar
  // would make the person's shifts disappear from their phone.
  const later = why => { console.error('calendar:', why); return say('Try again in a few minutes.', 503, { 'Retry-After': '600' }) }
  const { url, key } = settings()
  if (!url || !key) return later('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing')
  let feed
  try {
    const res = await fetch(`${url}/rest/v1/rpc/calendar_feed`, {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return later(`database answered ${res.status}`)
    feed = await res.json()
  } catch (e) { return later(e.name) }
  if (!feed) return say('This calendar link was replaced or turned off. Get the new one in ShiftSync, under My shifts.', 404)

  return new Response(shiftsCalendar(feed.shifts, { lang: here.searchParams.get('lang') || 'en', appUrl: `${here.origin}/shifts` }), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="shifts.ics"',
      'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex',
    },
  })
}
export const HEAD = GET
