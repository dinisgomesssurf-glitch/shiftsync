import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useAct, useApp, useOrgData, useShiftsBetween } from '../data/hooks'
import { todayISO, weekStartOf } from '../lib/dates'
import { clashes, dayCount, fmtRange, groupRequests, shiftsDuring } from '../lib/timeOff'
import { Avatar, Button, Confirm, Dialog, Input, LoadError, Spinner, Tag } from '../ui/kit'
import { useToast } from '../ui/Toast'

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
  const visible = isManager ? all : all.filter(t => t.user_id === profile.id)

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>Time off</h1>
          <p>{isManager
            ? 'Answer requests here. Nobody is put on shifts on days they asked off, unless you decline.'
            : 'Ask for days off. You won’t be put on shifts those days unless your manager declines.'}</p>
        </div>
        <Button variant="primary" icon="plus" onClick={() => setAsking(true)}>Ask for time off</Button>
      </div>
      {isManager
        ? <ManagerView requests={visible} members={orgQ.data.members} />
        : <StaffView requests={visible} />}
      {asking && <AskDialog orgId={org.id} userId={profile.id} existing={all} onClose={() => setAsking(false)} />}
    </div>
  )
}

function StatusTag({ t }) {
  if (t.status === 'approved') return <Tag kind="good">Approved</Tag>
  if (t.status === 'rejected') return <Tag kind="bad">Declined</Tag>
  return <Tag kind="warn">Waiting for an answer</Tag>
}

function Days({ t }) {
  const n = dayCount(t)
  return <span className="small muted">{n} {n === 1 ? 'day' : 'days'}</span>
}

function PastList({ items, renderName }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <section className="stack">
      <button type="button" className="btn btn-quiet btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? 'Hide past and declined' : `Show past and declined (${items.length})`}
      </button>
      {open && (
        <div className="card card-flush list">
          {items.map(t => (
            <div key={t.id} className="to-item past">
              <div className="grow">
                {renderName && <b className="to-name">{renderName(t)}</b>}
                <span className="to-when">{fmtRange(t)}</span>
                {t.reason && <span className="small muted to-reason">{t.reason}</span>}
              </div>
              <StatusTag t={t} />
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
          <h2>No time off planned</h2>
          <p>Going away or have an appointment? Ask early so your manager can plan around it.</p>
        </div>
      ) : (
        <section className="stack">
          <h2>Your requests</h2>
          <div className="card card-flush list">
            {current.map(t => (
              <div key={t.id} className="to-item">
                <div className="grow">
                  <span className="to-when">{fmtRange(t)}</span>
                  <span className="row-wrap" style={{ marginTop: 4 }}><StatusTag t={t} /><Days t={t} /></span>
                  {t.reason && <span className="small muted to-reason">{t.reason}</span>}
                </div>
                {t.status === 'pending'
                  ? <Button size="sm" variant="quiet" onClick={() => act(() => api.deleteTimeOff(t.id), { done: 'Request withdrawn', refresh: ['org'] })}>Withdraw</Button>
                  : <span className="small muted to-hint">To cancel, ask your manager</span>}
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
  const nameOf = t => members.find(m => m.id === t.user_id)?.name || 'Someone who left'
  const first = t => nameOf(t).split(' ')[0]

  // Shifts already planned on requested days, so the manager sees the clash before deciding.
  const open = [...pending, ...upcoming]
  const until = open.reduce((a, t) => (t.end_date > a ? t.end_date : a), today)
  const shiftsQ = useShiftsBetween(org.id, today, until, open.length > 0)
  const shifts = shiftsQ.data || []

  const toast = useToast()
  async function decide(t, status) {
    if (!(await act(() => api.decideTimeOff(t.id, status, profile.id), { refresh: ['org'] }))) return
    const res = t.user_id === profile.id ? null : await api.notifyTimeOff(t.id)
    const told = res?.sent ? ` We’ve emailed ${first(t)}.` : ''
    toast(status === 'approved' ? `Approved. ${first(t)} won’t be scheduled ${fmtRange(t)}.${told}` : `Declined. ${first(t)} can be put on shifts those days now.${told}`)
  }

  const clash = t => {
    const during = shiftsDuring(shifts, t).filter(s => s.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    const n = during.length
    if (!n) return null
    return (
      <div className="note note-warn small to-clash">
        <span className="grow">{first(t)} already has {n} {n === 1 ? 'shift' : 'shifts'} on these days.{t.status === 'approved' ? ' Change them on the schedule.' : ' They’re flagged on the schedule. Change them, or decline the request.'}</span>
        <Button size="sm" onClick={() => navigate(`/schedule/${weekStartOf(during[0].date)}`)}>View week</Button>
      </div>
    )
  }

  return (
    <div className="stack-lg">
      <section className="stack">
        <h2>Waiting for you{pending.length > 0 && ` (${pending.length})`}</h2>
        {pending.length === 0 ? (
          <div className="card"><p className="muted">Nothing waiting. New requests from your team show up here.</p></div>
        ) : (
          <div className="card card-flush list">
            {pending.map(t => (
              <div key={t.id} className="to-item to-decide">
                <Avatar name={nameOf(t)} id={t.user_id} />
                <div className="grow stack" style={{ gap: 4 }}>
                  <div>
                    <b className="to-name">{nameOf(t)}</b>
                    <span className="to-when">{fmtRange(t)} <Days t={t} /></span>
                    {t.reason && <span className="small muted to-reason">“{t.reason}”</span>}
                  </div>
                  {clash(t)}
                  <div className="row-wrap to-actions">
                    <Button size="sm" variant="primary" icon="check" onClick={() => decide(t, 'approved')}>Approve</Button>
                    <Button size="sm" onClick={() => decide(t, 'rejected')}>Decline</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <h2>Coming up</h2>
        {upcoming.length === 0 ? (
          <div className="card"><p className="muted">Nobody has approved time off coming up.</p></div>
        ) : (
          <div className="card card-flush list">
            {upcoming.map(t => (
              <div key={t.id} className="to-item">
                <Avatar name={nameOf(t)} id={t.user_id} size="sm" />
                <div className="grow stack" style={{ gap: 4 }}>
                  <div>
                    <b className="to-name">{nameOf(t)}</b>
                    <span className="to-when">{fmtRange(t)} <Days t={t} /></span>
                    {t.reason && <span className="small muted to-reason">“{t.reason}”</span>}
                  </div>
                  {clash(t)}
                </div>
                <Button size="sm" variant="quiet" onClick={() => setCancel(t)}>Cancel</Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <PastList items={past} renderName={nameOf} />

      {cancel && (
        <Confirm title="Cancel this time off?" confirmLabel="Cancel time off" onClose={() => setCancel(null)}
          onConfirm={() => act(() => api.deleteTimeOff(cancel.id), { done: 'Time off cancelled', refresh: ['org'] })}>
          {first(cancel)} could be put on shifts {fmtRange(cancel)} again. Let them know you&rsquo;ve cancelled it.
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
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const to = end || start
  const error = !start ? null
    : start < today ? 'Pick a day from today onwards.'
    : to < start ? 'The last day can’t be before the first day.'
    : clashes(existing, userId, start, to).length ? 'You’ve already asked for time off on some of these days.'
    : null
  const n = start && !error ? dayCount({ start_date: start, end_date: to }) : 0

  async function send() {
    if (!start || error) return
    setBusy(true)
    const ok = await act(() => api.requestTimeOff(orgId, userId, { start_date: start, end_date: to, reason: reason.trim() }), {
      done: 'Request sent. You’ll see the answer here.', refresh: ['org'],
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog title="Ask for time off" onClose={onClose} width={460}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon="send" onClick={send} disabled={busy || !start || !!error}>Send request</Button></>}>
      <div className="stack">
        <div className="field-row">
          <Input label="First day off" type="date" min={today} value={start}
            onChange={e => { setStart(e.target.value); if (end && e.target.value > end) setEnd('') }} />
          <Input label="Last day off" type="date" min={start || today} value={end} hint={start && !end ? 'Leave empty for one day' : undefined}
            onChange={e => setEnd(e.target.value)} />
        </div>
        <Input label="Reason (optional)" value={reason} maxLength={200} onChange={e => setReason(e.target.value)}
          placeholder="Like “Exam” or “Family visit”" hint="Only your managers see this." />
        {error ? <div className="note note-bad" role="alert">{error}</div>
          : n > 0 && <p className="small muted">You&rsquo;re asking for {n} {n === 1 ? 'day' : 'days'}: {fmtRange({ start_date: start, end_date: to })}.</p>}
      </div>
    </Dialog>
  )
}
