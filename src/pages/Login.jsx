import { useEffect, useRef, useState } from 'react'
import { api } from '../data/hooks'
import { Button, Input } from '../ui/kit'
import { Brand } from '../app/Shell'
import { daysShort, timeRange } from '../lib/dates'
import { useToast } from '../ui/Toast'
import LanguageSwitch from '../ui/LanguageSwitch'
import { t } from '../i18n'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const USERNAME_RE = /^[a-z0-9_]{3,24}$/

export default function Login() {
  const toast = useToast()
  const [mode, setMode] = useState('in') // 'in' | 'up' | 'sent'
  const [f, setF] = useState({ name: '', username: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [nameState, setNameState] = useState(null)
  const set = k => e => setF(p => ({ ...p, [k]: k === 'username' ? e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') : e.target.value }))

  const timer = useRef()
  useEffect(() => {
    clearTimeout(timer.current)
    if (mode !== 'up' || !USERNAME_RE.test(f.username)) return
    timer.current = setTimeout(async () => {
      try { setNameState((await api.usernameAvailable(f.username)) ? 'ok' : 'taken') } catch { setNameState(null) }
    }, 350)
    return () => clearTimeout(timer.current)
  }, [f.username, mode])
  const usernameHint = !f.username ? t('login.usernameHint')
    : !USERNAME_RE.test(f.username) ? t('login.usernameLength') : nameState === 'ok' ? t('login.available') : null
  const usernameError = USERNAME_RE.test(f.username) && nameState === 'taken' ? t('login.taken') : null

  async function submit(e) {
    e.preventDefault(); setErr('')
    const email = f.email.trim()
    if (!EMAIL_RE.test(email)) return setErr(t('login.badEmail'))
    setBusy(true)
    if (mode === 'in') {
      const { error } = await api.signIn(email, f.password)
      if (error) setErr(/confirm/i.test(error.message) ? t('login.confirmFirst') : /invalid/i.test(error.message) ? t('login.wrong') : error.message)
    } else {
      if (!f.name.trim()) { setBusy(false); return setErr(t('login.needName')) }
      if (!USERNAME_RE.test(f.username)) { setBusy(false); return setErr(t('login.needUsername')) }
      if (f.password.length < 8) { setBusy(false); return setErr(t('login.shortPassword')) }
      const { data, error } = await api.signUp(email, f.password, { name: f.name.trim(), username: f.username })
      if (error) setErr(/username/i.test(error.message) ? t('login.usernameTaken') : /already/i.test(error.message) ? t('login.emailExists') : error.message)
      else if (!data?.session) setMode('sent')
    }
    setBusy(false)
  }

  return (
    <div className="auth">
      <div className="auth-form">
        <div className="stack-lg">
          <div className="spread"><Brand /><LanguageSwitch /></div>
          {mode === 'sent' ? (
            <div className="stack">
              <h1>{t('login.checkInbox')}</h1>
              <p className="muted">{t('login.sent', { email: <b>{f.email}</b> })}</p>
              <Button variant="primary" size="lg" block onClick={() => setMode('in')}>{t('login.goSignIn')}</Button>
              <Button variant="quiet" block onClick={async () => { const { error } = await api.resend(f.email.trim()); toast(error ? error.message : t('login.resent'), error ? 'error' : 'info') }}>{t('login.resend')}</Button>
            </div>
          ) : (
            <form className="stack" onSubmit={submit} noValidate>
              <div>
                <h1>{mode === 'in' ? t('login.welcomeBack') : t('login.createTitle')}</h1>
                <p className="muted" style={{ marginTop: 6 }}>{mode === 'in' ? t('login.signInLead') : t('login.createLead')}</p>
              </div>
              {mode === 'up' && <>
                <Input label={t('login.yourName')} value={f.name} onChange={set('name')} autoComplete="name" placeholder={t('login.namePlaceholder')} />
                <Input label={t('login.username')} value={f.username} onChange={set('username')} autoComplete="username" hint={usernameHint} error={usernameError} />
              </>}
              <Input label={t('login.email')} type="email" value={f.email} onChange={set('email')} autoComplete="email" placeholder={t('login.emailPlaceholder')} />
              <Input label={t('login.password')} type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} hint={mode === 'up' ? t('login.passwordHint') : null} />
              {err && <div className="note note-bad" role="alert">{err}</div>}
              <Button type="submit" variant="primary" size="lg" block disabled={busy}>{busy ? t('common.oneMoment') : mode === 'in' ? t('login.signIn') : t('login.createAccount')}</Button>
              <p className="small muted" style={{ textAlign: 'center' }}>
                {mode === 'in' ? t('login.newHere') : t('login.haveAccount')}
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr('') }}>{mode === 'in' ? t('login.createLink') : t('login.signIn')}</button>
              </p>
              <p className="small muted" style={{ textAlign: 'center' }}><a href="/demo">{t('login.demo')}</a></p>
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
