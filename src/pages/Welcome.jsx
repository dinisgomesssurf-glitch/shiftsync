import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, useApp } from '../data/hooks'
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
    const v = value.trim()
    if (!v) return setErr(mode === 'create' ? t('welcome.needName') : t('welcome.needCode'))
    setBusy(true)
    try {
      const id = mode === 'create' ? await api.createOrg(v) : await api.joinOrg(v.toUpperCase())
      await qc.invalidateQueries({ queryKey: ['orgs'] })
      setOrgId(id)
      navigate(mode === 'create' ? '/setup' : '/availability')
    } catch (e2) {
      setErr(/not found|invalid/i.test(e2.message) ? t('welcome.badCode') : errorText(e2))
    }
    setBusy(false)
  }

  return (
    <div className="wizard">
      <div className="spread"><Brand /><div className="row"><LanguageSwitch />{first ? <><Button variant="quiet" size="sm" onClick={() => navigate('/account')}>{t('shell.account')}</Button><Button variant="quiet" size="sm" onClick={() => api.signOut()}>{t('shell.signOut')}</Button></> : <Button variant="quiet" size="sm" onClick={() => navigate('/')}>{t('common.back')}</Button>}</div></div>
      <div className="stack-lg" style={{ marginTop: 40 }}>
        <div>
          <h1>{first ? t('welcome.hi', { name: profile.name.split(' ')[0] }) : t('welcome.addTitle')}</h1>
        </div>
        {!mode ? (
          <div className="card card-flush list">
            <button className="list-item" onClick={() => setMode('create')}>
              <span className="grow"><h3>{t('welcome.manage')}</h3><span className="muted small">{t('welcome.manageHint')}</span></span><span aria-hidden="true">›</span>
            </button>
            <button className="list-item" onClick={() => setMode('join')}>
              <span className="grow"><h3>{t('welcome.join')}</h3><span className="muted small">{t('welcome.joinHint')}</span></span><span aria-hidden="true">›</span>
            </button>
          </div>
        ) : (
          <form className="card stack" onSubmit={submit}>
            {mode === 'create'
              ? <Input label={t('welcome.businessName')} value={value} onChange={e => setValue(e.target.value)} placeholder={t('welcome.businessPlaceholder')} maxLength={60} autoFocus />
              : <Input label={t('welcome.joinCode')} value={value} onChange={e => setValue(e.target.value.toUpperCase())} placeholder="ABC123" hint={t('welcome.joinCodeHint')} autoFocus style={{ letterSpacing: '.12em', fontWeight: 600 }} />}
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
