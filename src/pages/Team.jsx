import { useState } from 'react'
import { api, useAct, useApp, useOrgData } from '../data/hooks'
import { dayShort, timeRange } from '../lib/dates'
import { t } from '../i18n'
import { Avatar, Button, Confirm, Dialog, Input, LoadError, More, Select, Spinner, Switch, Tag } from '../ui/kit'
import Icon from '../ui/Icon'
import InviteTeam from '../ui/InviteTeam'
import { RemindButton } from './schedule/MissingAvailability'
import { ownerId } from '../lib/owner'
import AccessSection from './team/AccessSection'

const num = v => (v === '' || v == null ? null : Number(v))

export default function Team() {
  const { org, profile } = useApp()
  const q = useOrgData(org.id)
  const [dialog, setDialog] = useState(null)
  if (q.error) return <LoadError error={q.error} retry={q.refetch} />
  if (!q.data) return <Spinner />
  const { members, roles, defaults } = q.data
  const missing = members.filter(m => m.id !== profile.id && !defaults.some(x => x.user_id === m.id))
  const person = dialog?.person && members.find(m => m.id === dialog.person)

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <div><h1>{t('team.title')}</h1><p>{t('team.lead', { count: members.length })}</p></div>
        <div className="row">
          <Button variant="quiet" onClick={() => setDialog({ roles: true })}>{t('team.roles')}</Button>
          <Button variant="primary" icon="plus" onClick={() => setDialog({ invite: true })}>{t('team.invite')}</Button>
        </div>
      </div>

      {missing.length > 0 && (
        <div className="note note-warn missing" style={{ marginBottom: 16 }}>
          <span className="grow">{t('missing.title', { count: missing.length })}</span><RemindButton />
        </div>
      )}
      <div className="card card-flush list">
        {members.map(m => {
          const hasUsual = defaults.some(x => x.user_id === m.id)
          return (
            <button key={m.id} type="button" className="list-item" onClick={() => setDialog({ person: m.id })}>
              <Avatar name={m.name} id={m.id} />
              <span className="grow">
                <b style={{ display: 'block' }}>{m.name}</b>
                <span className="small muted">
                  {m.target_hours != null ? t('team.target', { hours: Number(m.target_hours) }) : t('team.noTarget')}
                  {m.roleIds.length > 0 && ` · ${m.roleIds.map(id => roles.find(r => r.id === id)?.name).filter(Boolean).join(', ')}`}
                </span>
              </span>
              <span className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                {m.role === 'admin' && <Tag>{ownerId(q.data.org, members) === m.id ? t('role.owner') : t('role.manager')}</Tag>}
                {!hasUsual && <Tag kind="warn">{t('team.noAvailability')}</Tag>}
              </span>
              <Icon name="right" size={16} />
            </button>
          )
        })}
      </div>
      {members.length === 1 && <div className="note" style={{ marginTop: 16 }}>{t('team.justYou')}</div>}

      {dialog?.invite && <Dialog title={t('team.invite')} subtitle={t('team.inviteLead')} width={520} onClose={() => setDialog(null)}><InviteTeam org={q.data.org} canReset /></Dialog>}
      {dialog?.roles && <RolesDialog orgId={org.id} roles={roles} onClose={() => setDialog(null)} />}
      {person && <PersonDialog key={person.id} orgId={org.id} person={person} data={q.data} onClose={() => setDialog(null)} />}
    </div>
  )
}

function RolesDialog({ orgId, roles, onClose }) {
  const act = useAct()
  const [name, setName] = useState('')
  const add = async e => { e.preventDefault(); if (name.trim() && await act(() => api.addRole(orgId, name.trim()), { refresh: ['org'] })) setName('') }
  return (
    <Dialog title={t('team.roles')} subtitle={t('roles.lead')} onClose={onClose}>
      <div className="stack">
        {roles.length > 0 && (
          <div className="row-wrap">
            {roles.map(r => <span key={r.id} className="tag" style={{ height: 32, paddingRight: 4 }}>{r.name}
              <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label={t('roles.remove', { name: r.name })} onClick={() => act(() => api.deleteRole(r.id), { refresh: ['org'] })}><Icon name="close" size={14} /></button></span>)}
          </div>
        )}
        <form className="row" onSubmit={add} style={{ alignItems: 'flex-end' }}>
          <div className="grow"><Input label={t('roles.new')} value={name} onChange={e => setName(e.target.value)} placeholder={t('roles.placeholder')} maxLength={40} /></div>
          <Button type="submit" variant="primary">{t('common.add')}</Button>
        </form>
      </div>
    </Dialog>
  )
}

function PersonDialog({ orgId, person, data, onClose }) {
  const { profile } = useApp()
  const act = useAct()
  const { roles, rules, members } = data
  const [f, setF] = useState({
    target_hours: person.target_hours ?? '', max_hours: person.max_hours ?? '', hourly_rate: person.hourly_rate ?? '',
    senior: person.senior !== false,
  })
  const [confirm, setConfirm] = useState(false)
  const [withId, setWithId] = useState('')
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }))
  const first = person.name.split(' ')[0]
  const mine = rules.filter(r => r.member_id === person.id || r.other_member_id === person.id)
  const alone = mine.find(r => r.kind === 'cant_be_alone')
  const maxShifts = mine.find(r => r.kind === 'max_shifts_week')
  const apart = mine.filter(r => r.kind === 'cant_work_with')
  const required = mine.filter(r => r.kind === 'required_on_shift')
  const others = members.filter(m => m.id !== person.id && !apart.some(r => r.member_id === m.id || r.other_member_id === m.id))
  const quiet = { refresh: ['org'] }
  const extras = [f.max_hours !== '' && f.max_hours != null, !!maxShifts, !!alone, apart.length > 0, required.length > 0].filter(Boolean).length

  async function save() {
    const ok = await act(() => api.saveMember(orgId, person.id, {
      target_hours: num(f.target_hours), max_hours: num(f.max_hours), hourly_rate: num(f.hourly_rate), senior: f.senior, contract_type: person.contract_type || null,
    }), { done: t('person.saved', { name: first }), refresh: ['org'] })
    if (ok) onClose()
  }
  async function setMaxShifts(v) {
    if (maxShifts) await act(() => api.deleteRule(maxShifts.id), quiet)
    if (v) await act(() => api.addRule(orgId, { kind: 'max_shifts_week', member_id: person.id, params: { max: Number(v) } }), quiet)
  }

  return (
    <Dialog title={person.name} subtitle={person.role === 'admin' ? t('role.manager') : t('role.member')} width={520} onClose={onClose}
      footer={<>
        {person.id !== profile.id && person.id !== ownerId(data.org, members) && <Button variant="danger" className="left" onClick={() => setConfirm(true)}>{t('person.removeFromTeam')}</Button>}
        <Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.saveChanges')}</Button>
      </>}>
      <div className="stack-lg">
        <section className="stack">
          <div className="field-row">
            <Input label={t('person.target')} type="number" min="0" max="80" step="0.5" value={f.target_hours} onChange={set('target_hours')} hint={t('person.targetHint')} />
            <Input label={t('person.pay', { currency: data.org.currency || 'EUR' })} type="number" min="0" step="0.05" value={f.hourly_rate} onChange={set('hourly_rate')} hint={t('person.payHint', { name: first })} />
          </div>
        </section>

        {roles.length > 0 && (
          <section className="stack">
            <h3>{t('person.rolesTitle', { name: first })}</h3>
            <div className="row-wrap">
              {roles.map(r => {
                const on = person.roleIds.includes(r.id)
                return <Button key={r.id} size="sm" variant={on ? 'ink' : undefined} aria-pressed={on} onClick={() => act(() => api.setMemberRole(orgId, person.id, r.id, !on), quiet)}>{r.name}</Button>
              })}
            </div>
            {person.roleIds.length === 0 && <p className="small muted">{t('person.noRoles', { name: first })}</p>}
          </section>
        )}

        <More title={t('common.moreOptions')} hint={extras ? t('person.extrasSet', { count: extras }) : t('person.moreHint')}>
          <Input label={t('person.max')} type="number" min="0" max="80" step="0.5" value={f.max_hours} onChange={set('max_hours')} hint={t('person.maxHint')} />
          <Select label={t('person.maxShifts')} value={maxShifts?.params?.max || ''} onChange={e => setMaxShifts(e.target.value)}>
            <option value="">{t('person.noLimit')}</option>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
          </Select>
          <Switch checked={!!alone} onChange={on => act(() => (on ? api.addRule(orgId, { kind: 'cant_be_alone', member_id: person.id }) : api.deleteRule(alone.id)), quiet)}>{t('person.alone')}</Switch>
          <div className="field">
            <span className="label">{t('person.apart')}</span>
            <div className="row-wrap">
              {apart.map(r => {
                const other = members.find(m => m.id === (r.member_id === person.id ? r.other_member_id : r.member_id))
                return <span key={r.id} className="tag" style={{ height: 32, paddingRight: 4 }}>{other?.name || t('common.someone')}
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label={t('roles.remove', { name: other?.name || t('common.someone') })} onClick={() => act(() => api.deleteRule(r.id), quiet)}><Icon name="close" size={14} /></button></span>
              })}
              <select className="input" style={{ width: 'auto', minHeight: 34 }} aria-label={t('person.addApart')} value={withId}
                onChange={async e => { const v = e.target.value; setWithId(''); if (v) await act(() => api.addRule(orgId, { kind: 'cant_work_with', member_id: person.id, other_member_id: v }), quiet) }}>
                <option value="">{t('person.addPerson')}</option>{others.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          </div>
          {required.length > 0 && (
            <div className="field"><span className="label">{t('person.mustWork')}</span>
              <div className="row-wrap">{required.map(r => <span key={r.id} className="tag" style={{ height: 32, paddingRight: 4 }}>{dayShort(r.params?.weekday) || ''} {r.params?.start && r.params?.end ? timeRange(r.params.start, r.params.end) : ''}
                <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label={t('common.remove')} onClick={() => act(() => api.deleteRule(r.id), quiet)}><Icon name="close" size={14} /></button></span>)}</div>
            </div>
          )}
          <Switch checked={f.senior} onChange={v => setF(p => ({ ...p, senior: v }))}>{t('person.senior')}</Switch>
        </More>
        <AccessSection data={data} person={person} />
      </div>
      {confirm && <Confirm title={t('person.removeTitle', { name: first })} confirmLabel={t('common.remove')} onClose={() => setConfirm(false)}
        onConfirm={async () => { if (await act(() => api.removeMember(orgId, person.id), { done: t('person.removed', { name: first }), refresh: ['org', 'week'] })) onClose() }}>
        {t('person.removeBody', { name: first })}</Confirm>}
    </Dialog>
  )
}
