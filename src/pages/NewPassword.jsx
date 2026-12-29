import { useState } from 'react'
import { api } from '../data/hooks'
import { Button } from '../ui/kit'
import { Brand } from '../app/Shell'
import { useToast } from '../ui/Toast'
import LanguageSwitch from '../ui/LanguageSwitch'
import PasswordInput from '../ui/PasswordInput'
import { t } from '../i18n'

// Shown after someone opens the link in a "reset your password" email.
export default function NewPassword({ email, onDone }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault(); setErr('')
    if (password.length < 8) return setErr(t('login.shortPassword'))
    setBusy(true)
    const { error } = await api.setPassword(password)
    setBusy(false)
    if (error) return setErr(error.code === 'same_password' ? t('newPassword.same') : error.code === 'weak_password' ? t('newPassword.weak') : error.message)
    toast(t('newPassword.saved'))
    onDone()
  }

  return (
    <div className="wizard">
      <div className="spread"><Brand /><LanguageSwitch /></div>
      <form className="card stack" style={{ marginTop: 40 }} onSubmit={submit} noValidate>
        <div>
          <h1>{t('newPassword.title')}</h1>
          <p className="muted" style={{ marginTop: 6 }}>{t('newPassword.lead', { email: <b>{email}</b> })}</p>
        </div>
        {/* Lets password managers save the new password against the right account. */}
        <input type="email" autoComplete="username" value={email || ''} readOnly hidden />
        <PasswordInput label={t('newPassword.label')} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" hint={t('login.passwordHint')} autoFocus />
        {err && <div className="note note-bad" role="alert">{err}</div>}
        <Button type="submit" variant="primary" size="lg" block disabled={busy}>{busy ? t('common.oneMoment') : t('newPassword.save')}</Button>
        <Button variant="quiet" block onClick={onDone}>{t('newPassword.keep')}</Button>
      </form>
    </div>
  )
}
