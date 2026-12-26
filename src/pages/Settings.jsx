import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, IS_DEMO, useAct, useApp, useOrgData } from '../data/hooks'
import { RULE_PACKS } from '../lib/engineAdapter'
import { dayShort, daysShort, daypart, hhmm, timeRange } from '../lib/dates'
import { timezoneFor } from '../lib/places'
import { t } from '../i18n'
import { Button, Confirm, DayPicker, Dialog, Input, LoadError, More, Select, Spinner, Switch } from '../ui/kit'
import HoursEditor from '../ui/HoursEditor'

export default function Settings() {
  const { org } = useApp()
  const q = useOrgData(org.id)
  const { hash } = useLocation()
  useEffect(() => { if (q.data && hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [q.data, hash])
  if (q.error) return <LoadError error={q.error} retry={q.refetch} />
  if (!q.data) return <Spinner />
  const sections = [['shifts', t('settings.shifts')], ['hours', t('settings.hours')], ['business', t('settings.business')], ['scheduling', t('settings.scheduling')], ...(IS_DEMO ? [] : [['danger', t('settings.delete')]])]
  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <div className="page-head"><div><h1>{t('settings.title')}</h1></div></div>
      <div className="settings-grid">
        <nav className="settings-nav" aria-label={t('settings.sections')}>{sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}</nav>
        <div className="stack-lg">
          <ShiftsSection data={q.data} />
          <HoursSection key={JSON.stringify(q.data.hours)} data={q.data} />
          <BusinessSection key={q.data.org.name + q.data.org.jurisdiction + q.data.org.currency} data={q.data} />
          <SchedulingSection data={q.data} />
          <DangerSection data={q.data} />
        </div>
      </div>
    </div>
  )
}

// A "shift" here is the same template on one or more weekdays.
function groupTemplates(templates) {
  const map = new Map()
  for (const tp of templates) {
    const key = [tp.name, tp.start_time, tp.end_time, tp.role_id || '', tp.min_workers, tp.target_workers].join('|')
    if (!map.has(key)) map.set(key, { key, name: tp.name, start: hhmm(tp.start_time), end: hhmm(tp.end_time), role_id: tp.role_id || '', min: tp.min_workers, target: tp.target_workers, days: [], ids: [] })
    const g = map.get(key); g.days.push(tp.weekday); g.ids.push(tp.id)
  }
  return [...map.values()].sort((a, b) => Math.min(...a.days) - Math.min(...b.days) || a.start.localeCompare(b.start))
}
const dayText = days => {
  const s = [...days].sort()
  if (s.length === 7) return t('days.every')
  if (s.join() === '0,1,2,3,4') return t('days.weekdays')
  if (s.join() === '5,6') return t('days.weekends')
  return s.map(d => dayShort(d)).join(', ')
}

function ShiftsSection({ data }) {
  const [edit, setEdit] = useState(null)
  const groups = groupTemplates(data.templates)
  const roleName = id => data.roles.find(r => r.id === id)?.name
  return (
    <section id="shifts" className="card stack">
      <div className="spread">
        <div><h2>{t('settings.shifts')}</h2><p className="muted small">{t('settings.shiftsLead')}</p></div>
        <Button variant="primary" icon="plus" onClick={() => setEdit({})}>{t('shift.add')}</Button>
      </div>
      {groups.length === 0 ? <div className="note">{t('settings.noShifts')}</div> : (
        <div className="card card-flush list">
          {groups.map(g => (
            <button key={g.key} type="button" className="list-item" onClick={() => setEdit(g)}>
              <span className={`chip ${daypart(g.start, g.end)}`} style={{ width: 112, flex: 'none' }}><span>{timeRange(g.start, g.end)}</span></span>
              <span className="grow"><b style={{ display: 'block' }}>{g.name}</b><span className="small muted">{dayText(g.days)}{g.role_id && roleName(g.role_id) ? ` · ${roleName(g.role_id)}` : ''}</span></span>
              <span className="small muted num">{g.min === g.target ? t('settings.people', { count: g.min }) : t('settings.peopleRange', { min: g.min, max: g.target })}</span>
            </button>
          ))}
        </div>
      )}
      {edit && <ShiftTemplateDialog orgId={data.org.id} group={edit} roles={data.roles} onClose={() => setEdit(null)} />}
    </section>
  )
}

function ShiftTemplateDialog({ orgId, group, roles, onClose }) {
  const act = useAct()
  const editing = !!group.ids
  const [f, setF] = useState({ name: group.name || '', start: group.start || '08:30', end: group.end || '14:00', role_id: group.role_id || '', min: group.min ?? 1, extra: group.ids ? group.target - group.min : 0 })
  const [days, setDays] = useState(group.days || [0, 1, 2, 3, 4])
  const [err, setErr] = useState('')
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }))
  async function save() {
    if (!f.name.trim()) return setErr(t('tpl.needName'))
    if (!f.start || !f.end || f.start === f.end) return setErr(t('tpl.needTimes'))
    if (!days.length) return setErr(t('tpl.needDay'))
    const min = Math.max(0, parseInt(f.min) || 0), target = min + Math.max(0, parseInt(f.extra) || 0)
    if (target === 0) return setErr(t('tpl.needPerson'))
    const rows = days.map(weekday => ({ weekday, name: f.name.trim(), start_time: f.start, end_time: f.end, role_id: f.role_id || null, min_workers: min, target_workers: target }))
    const ok = await act(async () => { if (editing) await api.deleteTemplates(group.ids); await api.addTemplates(orgId, rows) }, { done: editing ? t('shift.updated') : t('shift.added'), refresh: ['org'] })
    if (ok) onClose()
  }
  return (
    <Dialog title={editing ? t('shift.change') : t('shift.add')} onClose={onClose} width={480}
      footer={<>
        {editing && <Button variant="danger" className="left" icon="trash" onClick={async () => { if (await act(() => api.deleteTemplates(group.ids), { done: t('shift.removed'), refresh: ['org'] })) onClose() }}>{t('common.remove')}</Button>}
        <Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{editing ? t('common.saveChanges') : t('shift.add')}</Button>
      </>}>
      <div className="stack">
        <Input label={t('common.name')} value={f.name} onChange={set('name')} placeholder={t('tpl.namePlaceholder')} maxLength={60} />
        <div className="row">
          <div className="field"><label htmlFor="t-from">{t('common.from')}</label><input id="t-from" className="input" type="time" step="900" value={f.start} onChange={set('start')} /></div>
          <div className="field"><label htmlFor="t-to">{t('common.to')}</label><input id="t-to" className="input" type="time" step="900" value={f.end} onChange={set('end')} /></div>
        </div>
        {f.start && f.end && f.end < f.start && <p className="small muted">{t('tpl.nextDay')}</p>}
        <div className="field"><span className="label">{t('tpl.on')}</span><DayPicker value={days} onChange={setDays} labels={daysShort()} /></div>
        <div className="field-row">
          <Input label={t('tpl.needed')} type="number" min="0" max="30" value={f.min} onChange={set('min')} />
          <Input label={t('tpl.extra')} type="number" min="0" max="30" value={f.extra} onChange={set('extra')} hint={t('tpl.extraHint')} />
        </div>
        {roles.length > 0 && <Select label={t('tpl.role')} value={f.role_id} onChange={set('role_id')}><option value="">{t('tpl.anyone')}</option>{roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}
        {err && <div className="note note-bad" role="alert">{err}</div>}
      </div>
    </Dialog>
  )
}

function HoursSection({ data }) {
  const act = useAct()
  const [hours, setHours] = useState(data.hours)
  const dirty = JSON.stringify(hours) !== JSON.stringify(data.hours)
  return (
    <section id="hours" className="card stack">
      <h2>{t('settings.hours')}</h2>
      <HoursEditor hours={hours} onChange={setHours} />
      {dirty && <div><Button variant="primary" onClick={() => act(() => api.saveHours(data.org.id, hours.map(h => ({ open_time: h.open_time, close_time: h.close_time }))), { done: t('hoursSection.saved'), refresh: ['org'] })}>{t('hoursSection.save')}</Button></div>}
    </section>
  )
}

function BusinessSection({ data }) {
  const act = useAct()
  const qc = useQueryClient()
  const [f, setF] = useState({ name: data.org.name, jurisdiction: data.org.jurisdiction || 'PT', currency: data.org.currency || 'EUR' })
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }))
  const dirty = f.name !== data.org.name || f.jurisdiction !== (data.org.jurisdiction || 'PT') || f.currency !== (data.org.currency || 'EUR')
  const pack = RULE_PACKS[f.jurisdiction]
  return (
    <section id="business" className="card stack">
      <h2>{t('settings.business')}</h2>
      <Input label={t('common.name')} value={f.name} onChange={set('name')} maxLength={60} />
      <div className="field-row">
        <Select label={t('business.location')} value={f.jurisdiction} onChange={set('jurisdiction')}>{Object.values(RULE_PACKS).map(p => <option key={p.jurisdiction} value={p.jurisdiction}>{t(`place.${p.jurisdiction}`)}</option>)}</Select>
        <Select label={t('business.currency')} value={f.currency} onChange={set('currency')}>{['EUR', 'CAD', 'USD', 'GBP'].map(c => <option key={c}>{c}</option>)}</Select>
      </div>
      {pack && (
        <div className="note"><div>
          <b>{t('business.rulesTitle', { place: placeIn(pack.jurisdiction) })}</b>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {pack.minRestHours != null && <li>{t('business.rest', { n: pack.minRestHours })}</li>}
            {pack.maxDailyHours != null && <li>{t('business.maxDaily', { n: pack.maxDailyHours })}</li>}
            {pack.maxWeeklyHours != null && <li>{t('business.maxWeekly', { n: pack.maxWeeklyHours })}</li>}
            {pack.weeklyRestHours != null && <li>{t('business.weeklyRest', { n: pack.weeklyRestHours })}</li>}
            {pack.breaks.map((b, i) => <li key={i}>{t('business.break', { minutes: b.minutes, hours: b.overHours })}</li>)}
          </ul>
          <p className="small" style={{ marginTop: 6 }}>{t('business.agreement')}</p>
        </div></div>
      )}
      {dirty && <div><Button variant="primary" disabled={!f.name.trim()} onClick={async () => { if (await act(() => api.updateOrg(data.org.id, { ...f, name: f.name.trim(), ...(f.jurisdiction !== data.org.jurisdiction ? { timezone: timezoneFor(f.jurisdiction) } : {}) }), { done: t('business.saved'), refresh: ['org'] })) qc.invalidateQueries({ queryKey: ['orgs'] }) }}>{t('business.save')}</Button></div>}
    </section>
  )
}

// "in Quebec" / "au Québec": place name inside a sentence.
const placeIn = code => t(`placeIn.${code}`)

function SchedulingSection({ data }) {
  const act = useAct()
  const o = data.org
  const save = (patch, done = t('common.saved')) => act(() => api.updateOrg(o.id, patch), { done, refresh: ['org'] })
  const [budget, setBudget] = useState(o.labor_budget ?? '')
  return (
    <section id="scheduling" className="card stack">
      <h2>{t('settings.scheduling')}</h2>
      <Switch checked={o.staff_see_team !== false} onChange={v => save({ staff_see_team: v })}>{t('sched.seeTeam')}</Switch>
      <Switch checked={o.assume_available !== false} onChange={v => save({ assume_available: v })}>{t('sched.assume')}</Switch>
      <More title={t('sched.moreTitle')} hint={t('sched.moreHint')}>
        <Select label={t('sched.preset')} value={o.generation_preset || 'balanced'} onChange={e => save({ generation_preset: e.target.value })}>
          {['balanced', 'cover_first', 'save_money'].map(p => <option key={p} value={p}>{t(`sched.${p}`)}</option>)}
        </Select>
        <div className="field-row">
          <Input label={t('sched.budget', { currency: o.currency || 'EUR' })} type="number" min="0" step="10" placeholder={t('sched.noBudget')} value={budget} onChange={e => setBudget(e.target.value)}
            onBlur={() => { const v = budget === '' ? null : Number(budget); if (v !== (o.labor_budget == null ? null : Number(o.labor_budget))) save({ labor_budget: v }) }} hint={t('sched.budgetHint')} />
          <Select label={t('sched.minStaff')} value={o.min_staff_while_open ?? 0} onChange={e => save({ min_staff_while_open: Number(e.target.value) })} hint={t('sched.minStaffHint')}>
            <option value={0}>{t('sched.noMinimum')}</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
          </Select>
        </div>
        <p className="small muted">{t('sched.fairNote')}</p>
      </More>
    </section>
  )
}

function DangerSection({ data }) {
  const act = useAct()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  if (IS_DEMO) return null
  return (
    <section id="danger" className="card stack">
      <h2>{t('danger.title')}</h2>
      <p className="muted">{t('danger.lead', { name: data.org.name })}</p>
      <div><Button variant="danger" onClick={() => setOpen(true)}>{t('danger.button', { name: data.org.name })}</Button></div>
      {open && <Confirm title={t('danger.confirmTitle', { name: data.org.name })} confirmLabel={t('danger.confirm')} onClose={() => setOpen(false)}
        onConfirm={async () => { if (await act(() => api.deleteOrg(data.org.id), { done: t('danger.deleted'), refresh: [] })) { await qc.invalidateQueries({ queryKey: ['orgs'] }); navigate('/') } }}>
        {t('danger.body')}</Confirm>}
    </section>
  )
}
