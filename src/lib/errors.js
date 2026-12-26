// Turns an error from the database or the network into a sentence people can act on.
import { t } from '../i18n'

const KNOWN = {
  stale_version: 'error.stale',
  owner_protected: 'error.ownerProtected',
  hand_over_first: 'error.handOverFirst',
  last_manager: 'error.lastManager',
  sign_in_again: 'error.signInAgain',
  wrong_password: 'error.wrongPassword',
  too_many_attempts: 'error.tooManyAttempts',
  too_many_businesses: 'error.tooManyBusinesses',
}

export function errorText(e) {
  const message = e?.message || ''
  if (message in KNOWN) return t(KNOWN[message])
  if (/not allowed|row-level security|permission denied/i.test(message)) return t('error.notAllowed')
  if (/failed to fetch|networkerror|load failed/i.test(message)) return t('error.offline')
  if (/timeout|timed out|connection terminated|too many connections/i.test(message)) return t('error.waking')
  return message || t('load.connection')
}
