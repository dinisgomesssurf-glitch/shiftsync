import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, useAct, useApp, useOrgData, useWeek } from '../data/hooks'
import { checkWeek, effectiveAvailability, openSlots, runGenerator, toEngineShifts, toSavePayload } from '../lib/engineAdapter'
import { addDaysISO, dayShort, fmtHours, fmtWeekRange, isISODate, parseISO, spanMinutes, timeRange, weekLabel, weekRelative, weekStartOf } from '../lib/dates'
import { fmtList, fmtMoney, getLocale, t } from '../i18n'
import { unfilledText, violationText } from '../i18n/engineText'
import { pendingInWeek, fmtRange } from '../lib/timeOff'
import { Button, Confirm, Empty, IconButton, LoadError, Menu, Spinner, Tag } from '../ui/kit'
import { useToast } from '../ui/Toast'
import Icon from '../ui/Icon'
import WeekGrid from './schedule/WeekGrid'
import DayView from './schedule/DayView'
import ChangesBar from './schedule/ChangesBar'
import { useDayView, ViewSwitch } from './schedule/useDayView'
import { AssignDialog, ShiftDialog } from './schedule/ShiftDialogs'
import MissingAvailability, { RemindButton } from './schedule/MissingAvailability'

export default function Schedule() {
  const { org, profile } = useApp()
  const { week } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const act = useAct()
  const weekStart = weekStartOf(isISODate(week) ? week : undefined)
  const orgQ = useOrgData(org.id)
  const weekQ = useWeek(org.id, weekStart)
  const [dialog, setDialog] = useState(null)
  const [building, setBuilding] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const dayView = useDayView(weekStart, week => navigate(`/schedule/${week}`))

  const d = orgQ.data, w = weekQ.data
  const ctx = useMemo(() => d && w && ({
    org: d.org, members: d.members, templates: d.templates, weekRows: w.weekRows, defaults: d.defaults,
    timeOff: d.timeOff, rules: d.rules, hours: d.hours, weekStart,
  }), [d, w, weekStart])
  const view = useMemo(() => {
    if (!ctx) return null
    const shifts = w.shifts
    const avail = effectiveAvailability({ members: ctx.members, weekRows: ctx.weekRows, defaults: ctx.defaults, weekStart, assumeAvailable: ctx.org.assume_available !== false })
    const open = shifts.length ? openSlots(ctx.templates, shifts, weekStart) : []
    let violations = []
    try { violations = shifts.length ? checkWeek(ctx, shifts) : [] } catch (e) { console.error(e) }
    const flagged = new Set(violations.filter(v => v.code !== 'below_min_staff').flatMap(v => v.shiftIds))
    return { shifts, avail, open, violations, flagged }
  }, [ctx, w, weekStart])

  if (orgQ.error || weekQ.error) return <LoadError error={orgQ.error || weekQ.error} retry={() => { orgQ.refetch(); weekQ.refetch() }} />
  if (!view) return <Spinner />

  const { shifts, avail, open, violations, flagged } = view
  const schedule = w.schedule
  const published = !!schedule?.published
  const hasShifts = shifts.length > 0
  const requiredOpen = open.filter(o => o.required)
  const go = n => navigate(`/schedule/${addDaysISO(weekStart, n * 7)}`)
  const getScheduleId = async () => schedule?.id || (await api.ensureWeek(org.id, weekStart)).id

  async function build(mode) {
    setBuilding(true)
    await act(async () => {
      const [sched, historyHours] = await Promise.all([api.ensureWeek(org.id, weekStart), api.historyHours(org.id, weekStart)])
      const existing = toEngineShifts(shifts).filter(s => s.memberId)
      const kept = existing.filter(s => mode === 'gaps' || s.locked)
      const wasLocked = new Set(existing.filter(s => s.locked).map(s => s.id))
      const { result, durationMs } = runGenerator({ ...ctx, lockedShifts: kept.map(s => ({ ...s, locked: true })), historyHours, seed: (sched.version || 1) * 7919 })
      await api.saveSchedule(sched.id, toSavePayload(result.shifts.map(s => ({ ...s, locked: wasLocked.has(s.id) }))), sched.version)
      const report = { preset: ctx.org.generation_preset, score: result.score, members: result.members, unfilled: result.unfilled.map(u => ({ slot: u.slot, summary: u.summary, breakdown: u.breakdown })) }
      await api.logRun({ schedule_id: sched.id, engine_version: result.engineVersion, seed: result.seed, score: result.score.total, duration_ms: durationMs, created_by: profile.id, result: { iterations: result.iterations }, explanations: report })
      const gaps = result.unfilled.filter(u => u.slot.mandatory).length
      toast(gaps ? t('schedule.builtGaps', { count: gaps }) : t('schedule.builtAll'))
    }, { refresh: ['week'] })
    setBuilding(false)
  }
  async function publish() {
    const ok = await act(() => api.setPublished(schedule.id, true), { refresh: ['week'] })
    if (!ok) return
    const res = await api.notify(schedule.id, 'published', getLocale())
    toast(typeof res?.sent === 'number' && res.sent > 0 ? t('schedule.publishedEmailed', { count: res.sent }) : t('schedule.publishedNoEmail'))
  }

  // ── Things that need a look ──
  const why = o => unfilledText(w.report?.unfilled?.find(u => u.slot.date === o.date && u.slot.start === o.start && u.slot.end === o.end))
  const nameOf = id => d.members.find(m => m.id === id)?.name || t('common.someone')
  const asked = pendingInWeek(d.timeOff, weekStart).filter(r => d.members.some(m => m.id === r.user_id))
  // People who haven't said when they can work, neither for this week nor in general.
  const assumes = d.org.assume_available !== false
  const missing = weekStart < weekStartOf() ? [] : d.members.filter(m => ['assumed', 'none'].includes(avail.source[m.id]))
  const othersMissing = missing.filter(m => m.id !== profile.id)
  const issues = [
    ...asked.map(r => ({ key: `to-${r.id}`, title: t('schedule.askedOff', { name: nameOf(r.user_id), dates: fmtRange(r) }), detail: t('schedule.askedOffDetail'), action: () => navigate('/time-off'), actionLabel: t('schedule.review') })),
    ...requiredOpen.map(o => ({ bad: true, key: o.key, title: t('schedule.nobody', { day: dayShort(o.weekday), time: timeRange(o.start, o.end), name: o.name }), detail: why(o), action: () => setDialog({ type: 'assign', slot: o }) })),
    ...(othersMissing.length ? [{ key: 'missing', title: t('missing.title', { count: othersMissing.length }), detail: `${fmtList(othersMissing.map(m => m.name))}. ${assumes ? t('missing.assumedBuilt') : t('missing.leftOutBuilt')}`, control: <RemindButton weekStart={weekStart} /> }] : []),
    ...violations.filter(v => !(v.code === 'below_min_staff' && requiredOpen.length)).map((v, i) => ({ key: `v${i}`, title: violationText(v) })),
  ]
  const totalHours = shifts.reduce((a, s) => a + (spanMinutes(s.start_time, s.end_time) - (s.break_minutes || 0)) / 60, 0)
  const cost = d.members.some(m => m.hourly_rate != null)
    ? shifts.reduce((a, s) => a + ((spanMinutes(s.start_time, s.end_time) - (s.break_minutes || 0)) / 60) * Number(d.members.find(m => m.id === s.user_id)?.hourly_rate || 0), 0) : null
  const fair = Object.fromEntries((w.report?.members || []).map(m => [m.memberId, m.fairTarget]))

  const setupSteps = [
    { done: d.templates.length > 0, title: t('schedule.stepShifts'), hint: t('schedule.stepShiftsHint'), to: '/settings#shifts', cta: t('schedule.stepShiftsCta') },
    { done: d.members.length > 1, title: t('schedule.stepTeam'), hint: t('schedule.stepTeamHint'), to: '/team', cta: t('schedule.stepTeamCta') },
    { done: hasShifts, title: t('schedule.stepBuild'), hint: t('schedule.stepBuildHint') },
  ]
  const needsSetup = !hasShifts && (d.templates.length === 0 || d.members.length <= 1)
  const nextStep = setupSteps.findIndex(s => !s.done)

  // The phone's day view and the week grid show the same things.
  const shared = {
    tools: dayView.phone && <ViewSwitch {...dayView} />,
    weekStart, members: d.members, shifts, open, templates: d.templates, availability: avail.windows, fair, flagged, roles: d.roles, timeOff: d.timeOff,
    onAdd: (memberId, date) => setDialog({ type: 'shift', memberId, date }),
    onEdit: shift => setDialog({ type: 'shift', shift }),
    onAssign: slot => setDialog({ type: 'assign', slot }),
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="weekbar">
          <IconButton icon="left" label={t('week.previous')} outlined onClick={() => go(-1)} />
          <IconButton icon="right" label={t('week.following')} outlined onClick={() => go(1)} />
          <div className="when" style={{ marginLeft: 6 }}>
            <strong>{fmtWeekRange(weekStart)}</strong>
            <span className="small muted">{weekLabel(weekStart) || parseISO(weekStart).getFullYear()}</span>
          </div>
          {weekStart !== weekStartOf() && <Button size="sm" variant="quiet" onClick={() => navigate('/schedule')}>{t('week.today')}</Button>}
        </div>
        {hasShifts && (
          <div className="row">
            <Menu items={[
              { label: t('schedule.fillGaps'), icon: 'spark', onClick: () => build('gaps') },
              { label: t('schedule.rebuildAll'), icon: 'spark', onClick: () => setDialog({ type: 'rebuild' }) },
              published && 'divider',
              published && { label: t('schedule.emailAgain'), icon: 'send', onClick: async () => {
                const r = await api.notify(schedule.id, 'updated', getLocale())
                // Everyone now has the latest week, so nothing is left to tell them. If some emails failed, keep the changes listed.
                if (r?.sent && !r.failed) await act(() => api.markWeekSent(schedule.id), { refresh: ['week'] })
                toast(r?.sent ? t('schedule.emailed', { count: r.sent }) : r?.skipped === 'debounce' ? t('schedule.emailedAlready') : t('schedule.noEmails'))
              } },
              published && { label: t('schedule.unpublish'), onClick: () => act(() => api.setPublished(schedule.id, false), { done: t('schedule.unpublished'), refresh: ['week'] }) },
              'divider',
              { label: t('schedule.clear'), icon: 'trash', danger: true, onClick: () => setDialog({ type: 'clear' }) },
            ]} trigger={p => <Button {...p} disabled={building}>{building ? t('schedule.building') : t('schedule.rebuild')}<Icon name="down" size={16} /></Button>} />
            {published
              ? <Tag kind="good"><Icon name="check" size={14} />{t('schedule.published')}</Tag>
              : <Button variant="primary" icon="send" onClick={() => (requiredOpen.length ? setDialog({ type: 'publish' }) : publish())}>{t('schedule.publish')}</Button>}
          </div>
        )}
      </div>

      {published && <ChangesBar key={schedule.id} scheduleId={schedule.id} sent={w.sent} shifts={shifts} members={d.members} meId={profile.id} act={act} />}

      {needsSetup ? (
        <div className="card card-flush" style={{ maxWidth: 640 }}>
          <div style={{ padding: '18px 18px 6px' }}><h2>{t('schedule.threeSteps')}</h2></div>
          <div className="list steps">
            {setupSteps.map((s, i) => (
              <div key={i} className={`step${s.done ? ' done' : i === nextStep ? ' next' : ''}`}>
                <span className="n">{s.done ? <Icon name="check" size={16} /> : i + 1}</span>
                <span className="grow"><b>{s.title}</b>{!s.done && <span className="small muted" style={{ display: 'block' }}>{s.hint}</span>}</span>
                {!s.done && i === nextStep && (s.to ? <Link className="btn btn-primary btn-sm" to={s.to}>{s.cta}</Link>
                  : <Button variant="primary" size="sm" icon="spark" onClick={() => build('all')} disabled={building}>{t('schedule.build')}</Button>)}
              </div>
            ))}
          </div>
        </div>
      ) : !hasShifts ? (
        <div className="card stack">
          {asked.length > 0 && (
            <div className="note note-warn spread">
              <span>{asked.length === 1 ? t('schedule.askedOffOne', { name: nameOf(asked[0].user_id) }) : t('schedule.askedOffMany', { count: asked.length })} {t('schedule.askedOffKept')}</span>
              <Button size="sm" onClick={() => navigate('/time-off')}>{t('schedule.review')}</Button>
            </div>
          )}
          <MissingAvailability people={missing} assumed={assumes} weekStart={weekStart} />
          <Empty title={t({ this: 'schedule.emptyThis', next: 'schedule.emptyNext', last: 'schedule.emptyLast' }[weekRelative(weekStart)] || 'schedule.emptyOther')}
            action={<Button variant="primary" size="lg" icon="spark" onClick={() => build('all')} disabled={building}>{building ? t('schedule.building') : missing.length ? t('schedule.buildAnyway') : t('schedule.build')}</Button>}>
            {t('schedule.emptyLead', { count: d.templates.length })}
          </Empty>
        </div>
      ) : (
        <div className="stack-lg">
          <div>
            <div className="stats">
              <Tag kind={requiredOpen.length ? 'bad' : 'good'}>{requiredOpen.length ? t('schedule.toFill', { count: requiredOpen.length }) : t('schedule.allCovered')}</Tag>
              <Tag>{cost != null ? t('schedule.hoursCost', { hours: <span className="num">{fmtHours(totalHours)}</span>, amount: fmtMoney(cost, d.org.currency) }) : <span className="num">{fmtHours(totalHours)}</span>}</Tag>
              {!published && <Tag kind="action">{t('schedule.draft')}</Tag>}
            </div>
            {dayView.on
              ? <DayView {...shared} day={dayView.day} onDay={dayView.setDay} />
              : <WeekGrid {...shared} source={avail.source} />}
          </div>

          {issues.length > 0 && (
            <section className="card card-flush" aria-label={t('schedule.checkLabel')}>
              <div style={{ padding: '16px 18px 8px' }}><h2>{t('schedule.toCheck', { count: issues.length })}</h2></div>
              <div className="list">
                {(showAll ? issues : issues.slice(0, 5)).map(it => (
                  <div key={it.key} className={`issue${it.bad ? ' bad' : ''}`}>
                    <span className="dot" />
                    <span className="grow"><b>{it.title}</b>{it.detail && <span className="small muted" style={{ display: 'block' }}>{it.detail}</span>}</span>
                    {it.control || (it.action && <Button size="sm" onClick={it.action}>{it.actionLabel || t('schedule.assign')}</Button>)}
                  </div>
                ))}
                {issues.length > 5 && <button className="list-item" onClick={() => setShowAll(!showAll)}><span className="muted small">{showAll ? t('schedule.showFewer') : t('schedule.showMore', { count: issues.length - 5 })}</span></button>}
              </div>
            </section>
          )}
        </div>
      )}

      {dialog?.type === 'shift' && <ShiftDialog ctx={ctx} shifts={shifts} shift={dialog.shift} memberId={dialog.memberId} date={dialog.date} getScheduleId={getScheduleId} act={act} onClose={() => setDialog(null)} />}
      {dialog?.type === 'assign' && <AssignDialog ctx={ctx} shifts={shifts} slot={dialog.slot} getScheduleId={getScheduleId} act={act} onClose={() => setDialog(null)} />}
      {dialog?.type === 'rebuild' && <Confirm title={t('schedule.rebuildTitle')} confirmLabel={t('schedule.rebuildConfirm')} onConfirm={() => build('all')} onClose={() => setDialog(null)}>{t('schedule.rebuildBody')}</Confirm>}
      {dialog?.type === 'publish' && <Confirm title={t('schedule.publishGapsTitle', { count: requiredOpen.length })} confirmLabel={t('schedule.publishAnyway')} onConfirm={publish} onClose={() => setDialog(null)}>{t('schedule.publishGapsBody')}</Confirm>}
      {dialog?.type === 'clear' && <Confirm title={t('schedule.clearTitle')} confirmLabel={t('schedule.clearButton')} onClose={() => setDialog(null)}
        onConfirm={() => act(() => api.saveSchedule(schedule.id, [], schedule.version), { done: t('schedule.cleared'), refresh: ['week'] })}>{t('schedule.clearBody')}</Confirm>}
    </div>
  )
}
