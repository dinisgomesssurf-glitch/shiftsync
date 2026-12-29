import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useAct, useApp } from '../data/hooks'
import { Brand } from '../app/Shell'
import { errorText } from '../lib/errors'
import { todayISO } from '../lib/dates'
import { t } from '../i18n'
import { Button, Confirm, Dialog, Input, Tag } from '../ui/kit'
import { useToast } from '../ui/Toast'
import LanguageSwitch from '../ui/LanguageSwitch'
import { LegalLinks } from '../ui/LegalNote'

/** alone: the person isn't in a business yet, so there is no menu around the page. */
export default function Account({ alone }) {
  const navigate = useNavigate()
  const page = (
    <div className="page page-narrow">
      <div className="page-head"><div><h1>{t('account.title')}</h1></div></div>
      <div className="stack-lg">
        <Details />
        <Businesses />
        <MyData />
        <DeleteAccount />
        <LegalLinks />
      </div>
    </div>
  )
  if (!alone) return page
  return (
    <div className="wizard stack-lg">
      <div className="spread"><Brand /><Button variant="quiet" size="sm" onClick={() => navigate('/')}>{t('common.back')}</Button></div>
      {page}
    </div>
  )
}

function Details() {
  const { profile, reloadProfile } = useApp()
  const act = useAct()
  const [name, setName] = useState(profile.name)
  const clean = name.trim()
  async function save(e) {
    e.preventDefault()
    if (await act(() => api.renameMe(profile.id, clean), { done: t('common.saved'), refresh: ['org'] })) reloadProfile()
  }
  return (
    <section className="card stack">
      <h2>{t('account.details')}</h2>
      <form className="stack" onSubmit={save}>
        <Input label={t('common.name')} hint={t('account.nameHint')} value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)} />
        <Input label={t('login.email')} hint={t('account.emailHint')} value={profile.email || ''} readOnly />
        <div className="field"><span className="label">{t('lang.label')}</span><div><LanguageSwitch /></div></div>
        <div><Button type="submit" variant="primary" disabled={!clean || clean === profile.name}>{t('common.saveChanges')}</Button></div>
      </form>
    </section>
  )
}

function Businesses() {
  const { profile, orgs } = useApp()
  const act = useAct()
  const navigate = useNavigate()
  const [leaving, setLeaving] = useState(null)
  return (
    <section className="card card-flush">
      <div className="card-title"><h2>{t('shell.yourBusinesses')}</h2></div>
      {orgs.length === 0 ? <p className="muted card-rest">{t('account.noBusiness')}</p> : (
        <div className="list">
          {orgs.map(o => (
            <div key={o.id} className="list-item">
              <span className="grow"><b>{o.name}</b></span>
              <Tag>{o.role === 'admin' ? t('role.manager') : t('role.member')}</Tag>
              <Button size="sm" variant="danger" aria-label={t('account.leaveLabel', { name: o.name })} onClick={() => setLeaving(o)}>{t('account.leave')}</Button>
            </div>
          ))}
        </div>
      )}
      {leaving && <Confirm title={t('account.leaveTitle', { name: leaving.name })} confirmLabel={t('account.leave')} onClose={() => setLeaving(null)}
        onConfirm={async () => { if (await act(() => api.leaveOrg(leaving.id, profile.id), { done: t('account.left', { name: leaving.name }), refresh: ['orgs', 'org', 'week'] })) navigate('/') }}>
        {t('account.leaveBody')}</Confirm>}
    </section>
  )
}

function MyData() {
  const { profile } = useApp()
  const act = useAct()
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    await act(async () => {
      const data = await api.exportMyData(profile)
      const url = URL.createObjectURL(new Blob([JSON.stringify({ exported_at: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: `shiftsync-my-data-${todayISO()}.json` })
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }, { done: t('account.downloaded'), refresh: [] })
    setBusy(false)
  }
  return (
    <section className="card stack">
      <h2>{t('account.data')}</h2>
      <p className="muted">{t('account.dataLead')}</p>
      <div><Button onClick={download} disabled={busy}>{busy ? t('common.oneMoment') : t('account.download')}</Button></div>
    </section>
  )
}

function DeleteAccount() {
  const [open, setOpen] = useState(false)
  return (
    <section className="card stack">
      <h2>{t('account.delete')}</h2>
      <p className="muted">{t('account.deleteLead')}</p>
      <div><Button variant="danger" onClick={() => setOpen(true)}>{t('account.deleteButton')}</Button></div>
      {open && <DeleteDialog onClose={() => setOpen(false)} />}
    </section>
  )
}

function DeleteDialog({ onClose }) {
  const { profile } = useApp()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api.deleteAccount(profile, password)
      toast(t('account.deleted'))
    } catch (e2) {
      setErr(e2.message === 'hand_over_first' && e2.details ? t('account.deleteBlocked', { names: e2.details }) : errorText(e2))
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('account.deleteTitle')} width={440} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">{t('account.deleteShifts')}</p>
        <p className="muted">{t('account.deleteBusinesses')}</p>
        <Input label={t('account.password')} hint={t('account.passwordHint')} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        {err && <div className="note note-bad" role="alert">{err}</div>}
        <div className="dialog-foot">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="ink" disabled={busy || !password}>{busy ? t('common.oneMoment') : t('account.deleteForever')}</Button>
        </div>
      </form>
    </Dialog>
  )
}
