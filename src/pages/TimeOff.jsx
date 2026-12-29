import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useAct, useApp, useOrgData, useShiftsBetween } from '../data/hooks'
import { quarterHours, todayISO, weekStartOf } from '../lib/dates'
import { clashes, dayCount, fmtRange, groupRequests, isPartDay, shiftsDuring } from '../lib/timeOff'
import { Avatar, Button, Confirm, Dialog, Input, LoadError, Spinner, Switch, Tag, TimeSelect } from '../ui/kit'
import { useToast } from '../ui/Toast'
import { getLocale, t } from '../i18n'

// Time off. Staff ask for days off and see what happened to their requests.
// Managers see the same screen with everyone's requests and approve or decline.
// Approved days are passed to the scheduling engine, which never places someone
// on a day they have off.
export default function TimeOff() {
  const { org, profile, isManager } = useApp()
  const orgQ = useOrgData(org.id)
  const [asking, setAsking] = useState(false)
  if (orgQ.error) return <LoadError error={orgQ.error} retry={orgQ.refetch} />
  if (!orgQ.data) return <Spinner />

  const all = orgQ.data.timeOff || []
  // Staff only ever see their own requests (the database enforces it too).
  const visible = isManager ? all : all.filter(r => r.user_id === profile.id)

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t('timeOff.title')}</h1>
          <p>{isManager ? t('timeOff.leadManager') : t('timeOff.leadStaff')}</p>
        </div>
        <Button variant={isManager ? undefined : 'primary'} icon="plus" onClick={() => setAsking(true)}>{t(isManager ? 'timeOff.askManager' : 'timeOff.ask')}</Button>
      </div>
      {isManager
        ? <ManagerView requests={visible} members={orgQ.data.members} />
        : <StaffView requests={visible} />}
      {asking && <AskDialog orgId={org.id} userId={profile.id} existing={all} onClose={() => setAsking(false)} />}
    </div>
  )
}

function StatusTag({ r }) {
  if (r.status === 'approved') return <Tag kind="good">{t('timeOff.approved')}</Tag>
  if (r.status === 'rejected') return <Tag kind="bad">{t('timeOff.declined')}</Tag>
  return <Tag kind="warn">{t('timeOff.waiting')}</Tag>
}

function Days({ r }) {
  if (isPartDay(r)) return null // the hours are already in the date
  return <span className="small muted">{t('timeOff.days', { count: dayCount(r) })}</span>
}

function PastList({ items, renderName }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <section className="stack">
      <button type="button" className="btn btn-quiet btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? t('timeOff.hidePast') : t('timeOff.showPast', { count: items.length })}
      </button>
      {open && (
        <div className="card card-flush list">
          {items.map(r => (
            <div key={r.id} className="to-item past">
              <div className="grow">
                {renderName && <b className="to-name">{renderName(r)}</b>}
                <span className="to-when">{fmtRange(r)}</span>
                {r.reason && <span className="small muted to-reason">{r.reason}</span>}
              </div>
              <StatusTag r={r} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function StaffView({ requests }) {
  const act = useAct()
  const { pending, upcoming, past } = groupRequests(requests, todayISO())
  const current = [...pending, ...upcoming].sort((a, b) => a.start_date.localeCompare(b.start_date))
  return (
    <div className="stack-lg">
      {current.length === 0 ? (
        <div className="card empty">
          <h2>{t('timeOff.noneTitle')}</h2>
          <p>{t('timeOff.noneLead')}</p>
        </div>
      ) : (
        <section className="stack">
          <h2>{t('timeOff.yours')}</h2>
          <div className="card card-flush list">
            {current.map(r => (
              <div key={r.id} className="to-item">
                <div className="grow">
                  <span className="to-when">{fmtRange(r)}</span>
                  <span className="row-wrap" style={{ marginTop: 4 }}><StatusTag r={r} /><Days r={r} /></span>
                  {r.reason && <span className="small muted to-reason">{r.reason}</span>}
                </div>
                {r.status === 'pending'
                  ? <Button size="sm" variant="quiet" onClick={() => act(() => api.deleteTimeOff(r.id), { done: t('timeOff.withdrawn'), refresh: ['org'] })}>{t('timeOff.withdraw')}</Button>
                  : <span className="small muted to-hint">{t('timeOff.askToCancel')}</span>}
              </div>
            ))}
          </div>
        </section>
      )}
      <PastList items={past} />
    </div>
  )
}

function ManagerView({ requests, members }) {
  const act = useAct()
  const { org, profile } = useApp()
  const navigate = useNavigate()
  const [cancel, setCancel] = useState(null)
  const today = todayISO()
  const { pending, upcoming, past } = groupRequests(requests, today)
  const nameOf = r => members.find(m => m.id === r.user_id)?.name || t('timeOff.someoneLeft')
  const first = r => nameOf(r).split(' ')[0]

  // Shifts already planned on requested days, so the manager sees the clash before deciding.
  const open = [...pending, ...upcoming]
  const until = open.reduce((a, r) => (r.end_date > a ? r.end_date : a), today)
  const shiftsQ = useShiftsBetween(org.id, today, until, open.length > 0)
  const shifts = shiftsQ.data || []

  const toast = useToast()
  async function decide(r, status) {
    if (!(await act(() => api.decideTimeOff(r.id, status, profile.id), { refresh: ['org'] }))) return
    const res = r.user_id === profile.id ? null : await api.notifyTimeOff(r.id, getLocale())
    const told = res?.sent ? ' ' + t('timeOff.emailed', { name: first(r) }) : ''
    toast((status === 'approved' ? t('timeOff.approvedToast', { name: first(r), dates: fmtRange(r) }) : t('timeOff.declinedToast', { name: first(r) })) + told)
  }

  const clash = r => {
    const during = shiftsDuring(shifts, r).filter(s => s.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    const n = during.length
    if (!n) return null
    return (
      <div className="note note-warn small to-clash">
        <span className="grow">{t('timeOff.clash', { name: first(r), count: n })} {r.status === 'approved' ? t('timeOff.clashApproved') : t('timeOff.clashPending')}</span>
        <Button size="sm" onClick={() => navigate(`/schedule/${weekStartOf(during[0].date)}`)}>{t('timeOff.viewWeek')}</Button>
      </div>
    )
  }

  return (
    <div className="stack-lg">
      <section className="stack">
        <h2>{t('timeOff.waitingForYou')}{pending.length > 0 && ` (${pending.length})`}</h2>
        {pending.length === 0 ? (
          <div className="card"><p className="muted">{t('timeOff.nothingWaiting')}</p></div>
        ) : (
          <div className="card card-flush list">
            {pending.map(r => (
              <div key={r.id} className="to-item to-decide">
                <Avatar name={nameOf(r)} id={r.user_id} />
                <div className="grow stack" style={{ gap: 4 }}>
                  <div>
                    <b className="to-name">{nameOf(r)}</b>
                    <span className="to-when">{fmtRange(r)} <Days r={r} /></span>
                    {r.reason && <span className="small muted to-reason">“{r.reason}”</span>}
                  </div>
                  {clash(r)}
                  <div className="row-wrap to-actions">
                    <Button size="sm" variant="primary" icon="check" onClick={() => decide(r, 'approved')}>{t('timeOff.approve')}</Button>
                    <Button size="sm" onClick={() => decide(r, 'rejected')}>{t('timeOff.decline')}</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <h2>{t('timeOff.comingUp')}</h2>
        {upcoming.length === 0 ? (
          <div className="card"><p className="muted">{t('timeOff.noneComing')}</p></div>
        ) : (
          <div className="card card-flush list">
            {upcoming.map(r => (
              <div key={r.id} className="to-item">
                <Avatar name={nameOf(r)} id={r.user_id} size="sm" />
                <div className="grow stack" style={{ gap: 4 }}>
                  <div>
                    <b className="to-name">{nameOf(r)}</b>
                    <span className="to-when">{fmtRange(r)} <Days r={r} /></span>
                    {r.reason && <span className="small muted to-reason">“{r.reason}”</span>}
                  </div>
                  {clash(r)}
                </div>
                <Button size="sm" variant="quiet" onClick={() => setCancel(r)}>{t('common.cancel')}</Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <PastList items={past} renderName={nameOf} />

      {cancel && (
        <Confirm title={t('timeOff.cancelTitle')} confirmLabel={t('timeOff.cancelConfirm')} onClose={() => setCancel(null)}
          onConfirm={() => act(() => api.deleteTimeOff(cancel.id), { done: t('timeOff.cancelled'), refresh: ['org'] })}>
          {t('timeOff.cancelBody', { name: first(cancel), dates: fmtRange(cancel) })}
        </Confirm>
      )}
    </div>
  )
}

function AskDialog({ orgId, userId, existing, onClose }) {
  const act = useAct()
  const today = todayISO()
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [part, setPart] = useState(false)
  const [from, setFrom] = useState('09:00')
  const [until, setUntil] = useState('13:00')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const to = end || start
  const oneDay = !!start && to === start
  const times = part && oneDay ? { start_time: from, end_time: until } : null
  const error = !start ? null
    : start < today ? t('timeOff.errPast')
    : to < start ? t('timeOff.errOrder')
    : clashes(existing, userId, start, to, times && [from, until]).length ? t('timeOff.errClash')
    : null
  const n = start && !error ? dayCount({ start_date: start, end_date: to }) : 0

  async function send() {
    if (!start || error) return
    setBusy(true)
    const ok = await act(() => api.requestTimeOff(orgId, userId, { start_date: start, end_date: to, ...times, reason: reason.trim() }), {
      done: t('timeOff.sent'), refresh: ['org'],
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog title={t('timeOff.ask')} onClose={onClose} width={460}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" icon="send" onClick={send} disabled={busy || !start || !!error}>{t('timeOff.send')}</Button></>}>
      <div className="stack">
        <div className="field-row">
          <Input label={t('timeOff.firstDay')} type="date" min={today} value={start}
            onChange={e => { setStart(e.target.value); if (end && e.target.value > end) setEnd('') }} />
          <Input label={t('timeOff.lastDay')} type="date" min={start || today} value={end} hint={start && !end ? t('timeOff.oneDayHint') : undefined}
            onChange={e => setEnd(e.target.value)} />
        </div>
        {oneDay && (
          <div className="stack">
            <Switch checked={part} onChange={setPart}>{t('timeOff.onlyPart')}</Switch>
            {part && (
              <div className="row">
                <span className="muted">{t('timeOff.partFrom')}</span>
                <TimeSelect aria-label={t('common.from')} value={from} onChange={v => { setFrom(v); if (v >= until) setUntil(quarterHours(v, true).at(3) || '24:00') }} />
                <span className="muted">{t('timeOff.partTo')}</span>
                <TimeSelect aria-label={t('common.to')} value={until} after={from} sameDay onChange={setUntil} />
              </div>
            )}
          </div>
        )}
        <Input label={t('timeOff.reason')} value={reason} maxLength={200} onChange={e => setReason(e.target.value)}
          placeholder={t('timeOff.reasonPlaceholder')} hint={t('timeOff.reasonHint')} />
        {error ? <div className="note note-bad" role="alert">{error}</div>
          : n > 0 && <p className="small muted">{t(times ? 'timeOff.askingPart' : 'timeOff.asking', { count: n, dates: fmtRange({ start_date: start, end_date: to, ...times }) })}</p>}
      </div>
    </Dialog>
  )
}
