import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useApp, useOrgData, useSwaps, useWeek } from '../data/hooks'
import { fmtDayShort, fmtHours, timeRange, weekStartOf } from '../lib/dates'
import { canTake, groupSwaps, hasStarted, hoursWith, markSeen, swapProblems, whyNot } from '../lib/swaps'
import { Avatar, Button, LoadError, Spinner, Tag } from '../ui/kit'
import { t } from '../i18n'
import { violationText } from '../i18n/engineText'
import { useSwapStep } from './swaps/useSwapStep'

// Shift swaps. Someone offers a shift, a colleague takes it, a manager approves.
// The schedule only changes at that last step.
export default function Swaps() {
  const { org, profile, isManager } = useApp()
  const orgQ = useOrgData(org.id)
  const swapsQ = useSwaps(org.id, profile.id)
  const navigate = useNavigate()
  const groups = useMemo(() => groupSwaps(swapsQ.data, profile.id, isManager), [swapsQ.data, profile.id, isManager])
  useEffect(() => markSeen(profile.id, groups.offers), [profile.id, groups])
  if (orgQ.error || swapsQ.error) return <LoadError error={orgQ.error || swapsQ.error} retry={() => { orgQ.refetch(); swapsQ.refetch() }} />
  if (!orgQ.data || !swapsQ.data) return <Spinner />

  const { waiting, offers, mine, past } = groups
  const data = orgQ.data
  const row = { data, me: profile.id, nameOf: id => data.members.find(m => m.id === id)?.name || t('timeOff.someoneLeft') }
  const nothing = !offers.length && !mine.length

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>{t('swaps.title')}</h1>
          <p>{isManager ? t('swaps.leadManager') : t('swaps.leadStaff')}</p>
        </div>
      </div>
      <div className="stack-lg">
        {isManager && (
          <Section title={t('swaps.waitingForYou')} count={waiting.length} empty={t('swaps.nothingWaiting')}>
            {waiting.map(w => <ToDecide key={w.id} swap={w} {...row} />)}
          </Section>
        )}
        {nothing && !isManager ? (
          <div className="card empty">
            <h2>{t('swaps.noneTitle')}</h2>
            <p>{t('swaps.noneLead')}</p>
            <Button icon="shifts" onClick={() => navigate('/shifts')}>{t('swaps.goMyShifts')}</Button>
          </div>
        ) : (
          <>
            {(offers.length > 0 || !isManager) && (
              <Section title={t('swaps.upForGrabs')} count={offers.length} empty={t('swaps.noOffers')}>
                {offers.map(w => <Offer key={w.id} swap={w} {...row} isManager={isManager} />)}
              </Section>
            )}
            {mine.length > 0 && (
              <Section title={t('swaps.yours')}>
                {mine.map(w => <Mine key={w.id} swap={w} {...row} />)}
              </Section>
            )}
          </>
        )}
        <Past items={past} {...row} />
      </div>
    </div>
  )
}

function Section({ title, count, empty, children }) {
  return (
    <section className="stack">
      <h2>{title}{count > 0 && ` (${count})`}</h2>
      {count === 0 ? <div className="card"><p className="muted">{empty}</p></div> : <div className="card card-flush list">{children}</div>}
    </section>
  )
}

/** Day and time of the shift, with the skill it needs. */
function When({ swap, data }) {
  const skill = data.roles.find(r => r.id === swap.role_id)?.name
  return <span className="to-when">{fmtDayShort(swap.date)}, {timeRange(swap.start_time, swap.end_time)}{skill && <span className="small muted"> · {skill}</span>}</span>
}
const Note = ({ swap }) => (swap.note ? <span className="small muted to-reason">“{swap.note}”</span> : null)

/** The week the shift is in, in the shape the rule checker wants. null while loading. */
function useWeekOf(swap, data) {
  const weekStart = weekStartOf(swap.date)
  const w = useWeek(data.org.id, weekStart).data
  return useMemo(() => w && {
    shifts: w.shifts,
    ctx: { org: data.org, members: data.members, templates: data.templates, weekRows: w.weekRows, defaults: data.defaults, timeOff: data.timeOff, rules: data.rules, hours: data.hours, weekStart },
  }, [w, data, weekStart])
}

/** A colleague's shift you could take. */
function Offer({ swap, data, me, nameOf, isManager }) {
  const step = useSwapStep()
  const [busy, setBusy] = useState(false)
  const week = useWeekOf(swap, data)
  const check = useMemo(() => week && canTake(week.ctx, week.shifts, swap, me), [week, swap, me])
  async function take() {
    setBusy(true)
    // A manager taking a shift doesn't need to ask anyone.
    const ok = isManager
      ? await step(async () => { await api.takeShift(swap.id); return api.decideSwap(swap.id, true) }, t('swaps.takenByManager'))
      : await step(() => api.takeShift(swap.id), t('swaps.taken'))
    if (!ok) setBusy(false)
  }
  async function close() {
    setBusy(true)
    if (!(await step(() => api.decideSwap(swap.id, false), t('swaps.closed', { name: nameOf(swap.from_user).split(' ')[0] })))) setBusy(false)
  }
  return (
    <div className="to-item">
      <Avatar name={nameOf(swap.from_user)} id={swap.from_user} />
      <div className="grow stack" style={{ gap: 4 }}>
        <div><b className="to-name">{nameOf(swap.from_user)}</b><When swap={swap} data={data} /><Note swap={swap} /></div>
        {check?.blocked && <p className="small muted">{t('swaps.cant', { reason: whyNot(check.blocked) })}</p>}
        {check && !check.blocked && check.unsure && <div className="note note-warn small to-clash">{t('swaps.unsure')}</div>}
        {check && (!check.blocked || isManager) && (
          <div className="row-wrap to-actions">
            {!check.blocked && <Button size="sm" variant={isManager ? undefined : 'primary'} icon="check" disabled={busy} onClick={take}>{t('swaps.take')}</Button>}
            {isManager && <Button size="sm" disabled={busy} onClick={close}>{t('swaps.close')}</Button>}
          </div>
        )}
      </div>
    </div>
  )
}

/** Your own offer, or a shift you said yes to. */
function Mine({ swap, data, me, nameOf }) {
  const step = useSwapStep()
  const [busy, setBusy] = useState(false)
  const offered = swap.from_user === me
  const other = nameOf(offered ? swap.to_user : swap.from_user).split(' ')[0]
  const run = (fn, done, opts) => async () => { setBusy(true); if (!(await step(fn, done, opts))) setBusy(false) }
  return (
    <div className="to-item">
      <div className="grow">
        <When swap={swap} data={data} />
        <span className="row-wrap" style={{ marginTop: 4 }}>
          <Tag kind={swap.status === 'taken' ? 'warn' : undefined}>{swap.status === 'taken' ? t('swaps.waitingManager') : t('swaps.waitingColleague')}</Tag>
        </span>
        <span className="small muted to-reason">{!offered ? t('swaps.youTake', { name: other }) : swap.status === 'taken' ? t('swaps.theyTake', { name: other }) : t('swaps.stillYours')}</span>
      </div>
      {offered
        ? <Button size="sm" variant="quiet" disabled={busy} onClick={run(() => api.withdrawOffer(swap.id), t('swaps.withdrawn'), { email: swap.status === 'taken' })}>{t('swaps.withdraw')}</Button>
        : <Button size="sm" variant="quiet" disabled={busy} onClick={run(() => api.releaseShift(swap.id), t('swaps.released'), { email: false })}>{t('swaps.release')}</Button>}
    </div>
  )
}

/** A swap two people agreed on. The manager sees what it does to the week, then answers. */
function ToDecide({ swap, data, nameOf }) {
  const step = useSwapStep()
  const [busy, setBusy] = useState(false)
  const week = useWeekOf(swap, data)
  const found = useMemo(() => (week ? swapProblems(week.ctx, week.shifts, swap) : null), [week, swap])
  // Outside their usual hours isn't a problem by itself: they said yes to this shift.
  const outside = found?.some(v => v.code === 'unavailable')
  const problems = found?.filter(v => v.code !== 'unavailable')
  const from = nameOf(swap.from_user), to = nameOf(swap.to_user)
  const first = to.split(' ')[0]
  const target = data.members.find(m => m.id === swap.to_user)?.target_hours
  async function decide(approve) {
    setBusy(true)
    const done = approve ? t('swaps.approvedToast', { name: first, day: fmtDayShort(swap.date) }) : t('swaps.declinedToast', { name: from.split(' ')[0] })
    if (!(await step(() => api.decideSwap(swap.id, approve), sent => done + (sent ? ' ' + t('swaps.bothTold') : '')))) setBusy(false)
  }
  return (
    <div className="to-item to-decide">
      <div className="grow stack" style={{ gap: 6 }}>
        <div>
          <When swap={swap} data={data} />
          <span className="swap-people">
            <span><Avatar name={from} id={swap.from_user} size="sm" />{from}</span>
            <span className="muted" aria-label={t('swaps.goesTo')}>→</span>
            <span><Avatar name={to} id={swap.to_user} size="sm" /><b>{to}</b></span>
          </span>
          <Note swap={swap} />
        </div>
        {week && <p className="small muted">{target != null
          ? t('swaps.hoursTarget', { name: first, hours: fmtHours(hoursWith(week.shifts, swap, swap.to_user)), target: fmtHours(Number(target)) })
          : t('swaps.hours', { name: first, hours: fmtHours(hoursWith(week.shifts, swap, swap.to_user)) })}</p>}
        {outside && <p className="small muted">{t('swaps.outside', { name: first })}</p>}
        {hasStarted(swap) && <div className="note small">{t('swaps.alreadyStarted', { name: first })}</div>}
        {problems?.length > 0 && (
          <div className="note note-warn small" role="status"><div><b>{t('swaps.headsUp')}</b>{problems.map((p, i) => <div key={i}>{violationText(p)}</div>)}</div></div>
        )}
        {problems?.length === 0 && <span className="swap-ok small">{t('swaps.noProblems')}</span>}
        <div className="row-wrap to-actions">
          <Button size="sm" variant="primary" icon="check" disabled={busy || !problems} onClick={() => decide(true)}>{t('swaps.approve')}</Button>
          <Button size="sm" disabled={busy} onClick={() => decide(false)}>{t('swaps.decline')}</Button>
        </div>
      </div>
    </div>
  )
}

function Past({ items, data, nameOf }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <section className="stack">
      <button type="button" className="btn btn-quiet btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? t('swaps.hidePast') : t('swaps.showPast', { count: items.length })}
      </button>
      {open && (
        <div className="card card-flush list">
          {items.map(w => (
            <div key={w.id} className="to-item past">
              <div className="grow">
                <When swap={w} data={data} />
                <span className="small muted to-reason">{w.to_user ? t('swaps.pastPair', { from: nameOf(w.from_user), to: nameOf(w.to_user) }) : nameOf(w.from_user)}</span>
              </div>
              {w.status === 'approved' ? <Tag kind="good">{t('swaps.approved')}</Tag> : <Tag kind="bad">{t('swaps.declined')}</Tag>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
