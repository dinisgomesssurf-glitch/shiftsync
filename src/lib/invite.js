// Invite links and join codes. A link such as /join/ABC123 carries the code, so
// nobody has to type it. The code is remembered while someone creates an account
// or confirms their email, then used once.

const KEY = 'shiftsync.invite'
const KEEP_DAYS = 7
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O, 1/I/L

/** Reads a code out of what someone typed or pasted: "abc 123", "ABC123" or a whole invite link. */
export function codeFrom(text) {
  const link = /\/join\/([A-Za-z0-9]+)/.exec(text || '')
  return (link ? link[1] : text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

/** The code in a path like /join/ABC123, or null. */
export function codeFromPath(pathname) {
  return /^\/join\/[^/]+/.test(pathname || '') ? codeFrom(pathname) || null : null
}

export const inviteUrl = (code, { origin = window.location.origin, demo = false } = {}) => `${origin}${demo ? '/demo' : ''}/join/${code}`

const random = (n, letters) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => letters[b % letters.length]).join('')
/** A fresh join code, longer than the first one because nobody types it any more. */
export const newJoinCode = () => random(8, LETTERS)

/** The database wants a unique username. Nobody sees it, so make one from the name. */
export function usernameFrom(name) {
  const base = (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14)
  return `${base || 'user'}_${random(8, 'abcdefghjkmnpqrstuvwxyz23456789')}`
}

// ── Remembered while signing up ──
export function rememberInvite(code) {
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })) } catch { /* private mode */ }
}
export function rememberedInvite() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY))
    return v?.code && Date.now() - v.at < KEEP_DAYS * 86400000 ? codeFrom(v.code) : null
  } catch { return null }
}
export function forgetInvite() {
  try { localStorage.removeItem(KEY) } catch { /* private mode */ }
}
