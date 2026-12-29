import { useState } from 'react'
import { api } from '../data/hooks'
import { rememberInvite, usernameFrom } from '../lib/invite'
import { Button, Input } from '../ui/kit'
import { Brand } from '../app/Shell'
import { daysShort, timeRange } from '../lib/dates'
import { useToast } from '../ui/Toast'
import LanguageSwitch from '../ui/LanguageSwitch'
import PasswordInput from '../ui/PasswordInput'
import LegalNote from '../ui/LegalNote'
import { getLocale, t } from '../i18n'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const tooMany = error => error?.status === 429 || /rate_limit/.test(error?.code || '')

/** invite = the code from an invite link (/join/ABC123), if that's how they got here. */
export default function Login({ invite }) {
  const toast = useToast()
  const [mode, setMode] = useState(invite ? 'up' : 'in') // 'in' | 'up' | 'sent' | 'forgot' | 'forgotSent'
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [expired, setExpired] = useState(() => api.emailLink().expired)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }))
  const go = m => { setMode(m); setErr(''); setExpired(false) }

  async function signIn(email) {
    const { error } = await api.signIn(email, f.password)
    if (error) return /confirm/i.test(error.message) ? t('login.confirmFirst') : /invalid/i.test(error.message) ? t('login.wrong') : tooMany(error) ? t('login.tooMany') : error.message
  }
  async function signUp(email) {
    const name = f.name.trim()
    if (!name) return t('login.needName')
    if (f.password.length < 8) return t('login.shortPassword')
    const { data, error } = await api.signUp(email, f.password, { name, username: usernameFrom(name), lang: getLocale(), ...(invite ? { join_code: invite } : {}) })
    if (error) return /already/i.test(error.message) ? t('login.emailExists') : tooMany(error) ? t('login.tooMany') : error.message
    // Supabase answers "fine" for an email that already has an account, but sends nothing.
    if (data?.user && data.user.identities?.length === 0) return t('login.emailExists')
    if (!data?.session) go('sent')
  }
  async function sendReset(email) {
    const { error } = await api.sendPasswordReset(email)
    if (error) return tooMany(error) ? t('login.tooMany') : error.message
    go('forgotSent')
  }

  async function submit(e) {
    e.preventDefault(); setErr(''); setExpired(false)
    const email = f.email.trim()
    if (!EMAIL_RE.test(email)) return setErr(t('login.badEmail'))
    if (invite) rememberInvite(invite) // so they join as soon as they're in, even after confirming by email
    setBusy(true)
    const problem = await (mode === 'forgot' ? sendReset : mode === 'up' ? signUp : signIn)(email)
    setBusy(false)
    if (problem) setErr(problem)
  }

  const head = mode === 'forgot' ? ['login.forgotTitle', 'login.forgotLead']
    : invite ? ['login.inviteTitle', mode === 'up' ? 'login.inviteLead' : 'login.inviteSignInLead']
    : mode === 'up' ? ['login.createTitle', 'login.createLead'] : ['login.welcomeBack', 'login.signInLead']

  return (
    <div className="auth">
      <div className="auth-form">
        <div className="stack-lg">
          <div className="spread"><Brand /><LanguageSwitch /></div>
          {mode === 'sent' || mode === 'forgotSent' ? (
            <div className="stack">
              <h1>{t('login.checkInbox')}</h1>
              <p className="muted">{t(mode === 'forgotSent' ? 'login.forgotSent' : invite ? 'login.sentInvite' : 'login.sent', { email: <b>{f.email.trim()}</b> })}</p>
              <p className="small muted">{t('login.checkSpam')}</p>
              <Button variant="primary" size="lg" block onClick={() => go('in')}>{t('login.goSignIn')}</Button>
              <Button variant="quiet" block onClick={async () => {
                const { error } = await (mode === 'sent' ? api.resend : api.sendPasswordReset)(f.email.trim())
                toast(error ? (tooMany(error) ? t('login.tooMany') : error.message) : t('login.resent'), error ? 'error' : 'info')
              }}>{t('login.resend')}</Button>
            </div>
          ) : (
            <form className="stack" onSubmit={submit} noValidate>
              <div>
                <h1>{t(head[0])}</h1>
                <p className="muted" style={{ marginTop: 6 }}>{t(head[1])}</p>
              </div>
              {expired && <div className="note note-warn" role="status">{t('login.linkExpired')}</div>}
              {mode === 'up' && <Input label={t('login.yourName')} value={f.name} onChange={set('name')} autoComplete="name" placeholder={t('login.namePlaceholder')} hint={invite ? t('login.nameHint') : null} />}
              <Input label={t('login.email')} type="email" value={f.email} onChange={set('email')} autoComplete="email" placeholder={t('login.emailPlaceholder')} />
              {mode !== 'forgot' && <PasswordInput label={t('login.password')} value={f.password} onChange={set('password')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} hint={mode === 'up' ? t('login.passwordHint') : null} />}
              {mode === 'in' && <button type="button" className="btn btn-quiet btn-sm forgot" onClick={() => go('forgot')}>{t('login.forgot')}</button>}
              {err && <div className="note note-bad" role="alert">{err}</div>}
              {mode === 'up' && <LegalNote />}
              <Button type="submit" variant="primary" size="lg" block disabled={busy}>
                {busy ? t('common.oneMoment') : mode === 'forgot' ? t('login.sendLink') : invite ? t(mode === 'up' ? 'login.createAndJoin' : 'login.signInAndJoin') : t(mode === 'up' ? 'login.createAccount' : 'login.signIn')}
              </Button>
              {mode === 'forgot'
                ? <Button variant="quiet" block onClick={() => go('in')}>{t('login.backToSignIn')}</Button>
                : <p className="small muted" style={{ textAlign: 'center' }}>
                    {mode === 'in' ? t('login.newHere') : t('login.haveAccount')}
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => go(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? t('login.createLink') : t('login.signIn')}</button>
                  </p>}
              {!invite && mode !== 'forgot' && <p className="small muted" style={{ textAlign: 'center' }}><a href="/demo">{t('login.demo')}</a></p>}
            </form>
          )}
        </div>
      </div>
      <div className="auth-art" aria-hidden="true">
        <div>
          <h2>{t('login.art')}</h2>
          <div className="mini-rota">
            <span className="n" />{daysShort().slice(0, 5).map(d => <span key={d} className="n">{d}</span>)}
            <span className="n">Maya</span><span style={{ background: '#FFE8A3', color: '#5A4300' }}>{timeRange('08:30', '14:00')}</span><span className="e" /><span style={{ background: '#FFE8A3', color: '#5A4300' }}>{timeRange('08:30', '14:00')}</span><span className="e" /><span style={{ background: '#E2D4F5', color: '#40245F' }}>{timeRange('13:00', '18:00')}</span>
            <span className="n">Léo</span><span className="e" /><span style={{ background: '#FFD2B0', color: '#6B2F06' }}>{timeRange('10:00', '16:00')}</span><span style={{ background: '#E2D4F5', color: '#40245F' }}>{timeRange('13:00', '18:00')}</span><span style={{ background: '#FFE8A3', color: '#5A4300' }}>{timeRange('08:30', '14:00')}</span><span className="e" />
            <span className="n">Sara</span><span style={{ background: '#E2D4F5', color: '#40245F' }}>{timeRange('13:00', '18:00')}</span><span style={{ background: '#FFE8A3', color: '#5A4300' }}>{timeRange('08:30', '14:00')}</span><span className="e" /><span style={{ background: '#FFD2B0', color: '#6B2F06' }}>{timeRange('10:00', '16:00')}</span><span style={{ background: '#FFE8A3', color: '#5A4300' }}>{timeRange('08:30', '14:00')}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
