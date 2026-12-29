import { createClient } from '@supabase/supabase-js'

const supabaseUrl  = import.meta.env.VITE_SUPABASE_URL
const supabaseKey  = import.meta.env.VITE_SUPABASE_ANON_KEY

// Links in our sign-in emails come back as /#access_token=…&type=recovery, or as
// /#error_code=otp_expired when the link is too old. Read that before the client
// below clears it.
const hash = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.hash.slice(1))
export const emailLink = { resetPassword: hash.get('type') === 'recovery', expired: !!(hash.get('error_code') || hash.get('error')) }
if (emailLink.expired) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)

export const supabase = createClient(supabaseUrl, supabaseKey)
