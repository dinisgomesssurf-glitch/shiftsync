import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, useApp } from '../data/hooks'
import { codeFrom } from '../lib/invite'
import { joinError } from './Join'
import { Button, Input } from '../ui/kit'
import { Brand } from '../app/Shell'
import LanguageSwitch from '../ui/LanguageSwitch'
import { errorText } from '../lib/errors'
import { t } from '../i18n'

// First screen after sign-up, and where you add another business later.
export default function Welcome({ first }) {
  const { profile, setOrgId } = useApp()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [mode, setMode] = useState(null) // 'create' | 'join'
  const [value, setValue] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault(); setErr('')
    const v = mode === 'create' ? value.trim() : codeFrom(value)
    if (!v) return setErr(mode === 'create' ? t('welcome.needName') : t('welcome.needCode'))
    setBusy(true)
    try {
      const id = mode === 'create' ? await api.createOrg(v) : await api.joinOrg(v)
      await qc.invalidateQueries({ queryKey: ['orgs'] })
      setOrgId(id)
      navigate(mode === 'create' ? '/setup' : '/availability')
    } catch (e2) {
      setErr(mode === 'join' ? joinError(e2) : errorText(e2))
    }
    setBusy(false)
  }

  return (
    <div className="wizard">
      <div className="spread"><Brand /><LanguageSwitch /></div>
      <div className="stack-lg" style={{ marginTop: 40 }}>
        <div>
          <h1>{first ? t('welcome.hi', { name: profile.name.split(' ')[0] }) : t('welcome.addTitle')}</h1>
        </div>
        {!mode ? (
          <>
          <div className="card card-flush list">
            <button className="list-item" onClick={() => setMode('create')}>
              <span className="grow"><h3>{t('welcome.manage')}</h3><span className="muted small">{t('welcome.manageHint')}</span></span><span aria-hidden="true">›</span>
            </button>
            <button className="list-item" onClick={() => setMode('join')}>
              <span className="grow"><h3>{t('welcome.join')}</h3><span className="muted small">{t('welcome.joinHint')}</span></span><span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="stack">
            {first && <Button variant="quiet" block onClick={() => navigate('/account')}>{t('shell.account')}</Button>}
            <Button variant="quiet" block onClick={() => (first ? api.signOut() : navigate('/'))}>{first ? t('shell.signOut') : t('common.back')}</Button>
          </div>
          </>
        ) : (
          <form className="card stack" onSubmit={submit}>
            {mode === 'create'
              ? <Input label={t('welcome.businessName')} value={value} onChange={e => setValue(e.target.value)} placeholder={t('welcome.businessPlaceholder')} maxLength={60} autoFocus />
              : <Input label={t('welcome.joinCode')} value={value} onChange={e => setValue(/\/join\//.test(e.target.value) ? codeFrom(e.target.value) : e.target.value.toUpperCase())} placeholder="ABC123" hint={t('welcome.joinCodeHint')} autoFocus className="code-input" autoComplete="off" />}
            {err && <div className="note note-bad" role="alert">{err}</div>}
            <div className="row">
              <Button onClick={() => { setMode(null); setErr(''); setValue('') }}>{t('common.back')}</Button>
              <Button type="submit" variant="primary" disabled={busy}>{busy ? t('common.oneMoment') : mode === 'create' ? t('welcome.create') : t('welcome.joinButton')}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
