import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, useAct, useApp, useLastPlannedWeek, useOrgData, useWeek } from '../data/hooks'
import { checkWeek, copyReport, copyWeek, effectiveAvailability, openSlots, runGenerator, stillMatters, toEngineShifts, toSavePayload } from '../lib/engineAdapter'
import { sameWeek } from '../lib/undo'
import { addDaysISO, dayShort, fmtHours, fmtWeekRange, hasStarted, isISODate, nowLocal, parseISO, spanMinutes, timeRange, todayISO, weekLabel, weekRelative, weekStartOf } from '../lib/dates'
import { fmtList, fmtMoney, getLocale, t } from '../i18n'
import { unfilledText, violationText } from '../i18n/engineText'
import { pendingInWeek, fmtRange } from '../lib/timeOff'
import { Button, Confirm, Empty, IconButton, LoadError, Menu, Spinner, Tag } from '../ui/kit'
import { useToast } from '../ui/Toast'
import Icon from '../ui/Icon'
import WeekGrid from './schedule/WeekGrid'
import { AssignDialog, ShiftDialog } from './schedule/ShiftDialogs'
import ShareDialog from './schedule/ShareDialog'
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
  const lastPlannedQ = useLastPlannedWeek(org.id, weekStart, weekQ.data?.shifts.length === 0)
  const [dialog, setDialog] = useState(null)
  const [building, setBuilding] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const d = orgQ.data, w = weekQ.data
  const ctx = useMemo(() => d && w && ({
    org: d.org, members: d.members, templates: d.templates, weekRows: w.weekRows, defaults: d.defaults,
    timeOff: d.timeOff, rules: d.rules, hours: d.hours, weekStart,
  }), [d, w, weekStart])
  const view = useMemo(() => {
    if (!ctx) return null
    const shifts = w.shifts
    const now = nowLocal() // what already happened can't be filled or fixed, so it isn't listed
    const avail = effectiveAvailability({ members: ctx.members, weekRows: ctx.weekRows, defaults: ctx.defaults, weekStart, assumeAvailable: ctx.org.assume_available !== false })
    const open = shifts.length ? openSlots(ctx.templates, shifts, weekStart).filter(o => !hasStarted(o.date, o.start, now)) : []
    let violations = []
    try { violations = shifts.length ? checkWeek(ctx, shifts).filter(v => stillMatters(v, now)) : [] } catch (e) { console.error(e) }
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
  const relative = weekRelative(weekStart)
  const over = todayISO() > addDaysISO(weekStart, 6)
  const underWay = relative === 'this' && todayISO() > weekStart
  const copyFrom = lastPlannedQ.data
  const getScheduleId = async () => schedule?.id || (await api.ensureWeek(org.id, weekStart)).id

  /**
   * Replaces the whole week. make(sched, shiftRows) returns { shifts (engine shifts), run (log row), done (message) }.
   * The message has an Undo button that puts the old shifts back, unless the week was changed since.
   */
  async function replaceWeek(make) {
    setBuilding(true)
    await act(async () => {
      const before = await api.getWeek(org.id, weekStart) // fresh, so nobody's edit from a minute ago is lost
      const sched = before.schedule || await api.ensureWeek(org.id, weekStart)
      const { shifts: next, run, done } = await make(sched, before.shifts)
      const saved = toSavePayload(next)
      const version = await api.saveSchedule(sched.id, saved, sched.version)
      if (run) await api.logRun({ schedule_id: sched.id, created_by: profile.id, ...run })
      return { sched, version, saved, done, old: toSavePayload(toEngineShifts(before.shifts)), oldReport: before.report }
    }, {
      refresh: ['week'],
      done: r => r.done,
      undo: async r => {
        const now = await api.getWeek(org.id, weekStart)
        if (now.schedule?.version !== r.version || !sameWeek(toSavePayload(toEngineShifts(now.shifts)), r.saved)) throw new Error('changed_since')
        await api.saveSchedule(r.sched.id, r.old, r.version)
        // The reasons shown for open shifts come from the last run, so bring the old ones back too.
        await api.logRun({ schedule_id: r.sched.id, created_by: profile.id, engine_version: 'undo', explanations: r.oldReport || { unfilled: [] } })
      },
    })
    setBuilding(false)
  }
  const build = mode => replaceWeek(async (sched, rows) => {
    const historyHours = await api.historyHours(org.id, weekStart)
    const now = nowLocal()
    const existing = toEngineShifts(rows).filter(s => s.memberId)
    const begun = s => hasStarted(s.date, s.start, now)
    const onTeam = new Set(ctx.members.map(m => m.id))
    // Shifts that already happened always stay. Later ones stay when pinned or only filling gaps, and if the person is still here.
    const kept = existing.filter(s => begun(s) || ((mode === 'gaps' || s.locked) && onTeam.has(s.memberId)))
    const wasLocked = new Set(existing.filter(s => s.locked).map(s => s.id))
    const { result, durationMs } = runGenerator({ ...ctx, lockedShifts: kept.map(s => ({ ...s, locked: true })), historyHours, seed: (sched.version || 1) * 7919, notBefore: now })
    const report = { preset: ctx.org.generation_preset, score: result.score, members: result.members, unfilled: result.unfilled.map(u => ({ slot: u.slot, summary: u.summary, breakdown: u.breakdown })) }
    const gaps = result.unfilled.filter(u => u.slot.mandatory).length
    return {
      shifts: result.shifts.map(s => ({ ...s, locked: wasLocked.has(s.id) })),
      run: { engine_version: result.engineVersion, seed: result.seed, score: result.score.total, duration_ms: durationMs, result: { iterations: result.iterations }, explanations: report },
      done: gaps ? t('schedule.builtGaps', { count: gaps }) : result.shifts.length ? t('schedule.builtAll') : t('schedule.nothingLeft'),
    }
  })
  const copyLast = () => replaceWeek(async () => {
    const from = await api.getWeek(org.id, copyFrom)
    const copy = copyWeek(ctx, from.shifts, copyFrom)
    return {
      shifts: copy.shifts,
      run: { engine_version: 'copy', result: { from: copyFrom, copied: copy.shifts.length, left: copy.left.length }, explanations: copyReport(copy) },
      done: (copy.shifts.length ? t('schedule.copied', { count: copy.shifts.length }) : t('schedule.copiedNone')) + (copy.left.length ? ' ' + t('schedule.copiedLeft', { count: copy.left.length }) : ''),
    }
  })
  const clear = () => replaceWeek(async () => ({ shifts: [], done: t('schedule.cleared') }))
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

  const setupSteps = [
    { done: d.templates.length > 0, title: t('schedule.stepShifts'), hint: t('schedule.stepShiftsHint'), to: '/settings#shifts', cta: t('schedule.stepShiftsCta') },
    { done: d.members.length > 1, title: t('schedule.stepTeam'), hint: t('schedule.stepTeamHint'), to: '/team', cta: t('schedule.stepTeamCta') },
    { done: hasShifts, title: t('schedule.stepBuild'), hint: t('schedule.stepBuildHint') },
  ]
  const needsSetup = !hasShifts && (d.templates.length === 0 || d.members.length <= 1)
  const nextStep = setupSteps.findIndex(s => !s.done)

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
            <IconButton icon="print" className="desk-only" label={t('schedule.printShare')} outlined onClick={() => setDialog({ type: 'share' })} />
            <Menu items={[
              !over && { label: t('schedule.fillGaps'), icon: 'spark', onClick: () => build('gaps') },
              !over && { label: t('schedule.rebuildAll'), icon: 'spark', onClick: () => setDialog({ type: 'rebuild' }) },
              !over && 'divider',
              { label: t('schedule.printShare'), icon: 'print', onClick: () => setDialog({ type: 'share' }) },
              published && { label: t('schedule.emailAgain'), icon: 'send', onClick: async () => { const r = await api.notify(schedule.id, 'updated', getLocale()); toast(r?.sent ? t('schedule.emailed', { count: r.sent }) : r?.skipped === 'debounce' ? t('schedule.emailedAlready') : t('schedule.noEmails')) } },
              published && { label: t('schedule.unpublish'), onClick: () => act(() => api.setPublished(schedule.id, false), { done: t('schedule.unpublished'), refresh: ['week'] }) },
              'divider',
              { label: t('schedule.clear'), icon: 'trash', danger: true, onClick: () => setDialog({ type: 'clear' }) },
            ]} trigger={p => <Button {...p} disabled={building}>{building ? t('schedule.building') : over ? t('common.moreOptions') : t('schedule.rebuild')}<Icon name="down" size={16} /></Button>} />
            {published
              ? <Tag kind="good"><Icon name="check" size={14} />{t('schedule.published')}</Tag>
              : <Button variant="primary" icon="send" onClick={() => (requiredOpen.length ? setDialog({ type: 'publish' }) : publish())}>{t('schedule.publish')}</Button>}
          </div>
        )}
      </div>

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
          <Empty title={t({ this: 'schedule.emptyThis', next: 'schedule.emptyNext', last: 'schedule.emptyLast' }[relative] || 'schedule.emptyOther')}
            action={over ? <Button onClick={() => navigate('/schedule')}>{t('schedule.goThisWeek')}</Button> : (
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <Button variant="primary" size="lg" icon="spark" onClick={() => build('all')} disabled={building}>{building ? t('schedule.building') : missing.length ? t('schedule.buildAnyway') : t('schedule.build')}</Button>
                {copyFrom && <Button size="lg" icon="copy" onClick={copyLast} disabled={building}>{copyFrom === addDaysISO(weekStart, -7) ? t('schedule.copyLast') : t('schedule.copyWeek', { dates: fmtWeekRange(copyFrom) })}</Button>}
                {underWay && <Button size="lg" variant="quiet" onClick={() => go(1)}>{t('schedule.goNextWeek')}</Button>}
              </div>
            )}>
            {over ? t('schedule.emptyOver') : <>
              {t('schedule.emptyLead', { count: d.templates.length })}
              {underWay && ' ' + t('schedule.fromToday')}
            </>}
          </Empty>
        </div>
      ) : (
        <div className="stack-lg">
          <div>
            <div className="stats">
              <Tag kind={requiredOpen.length ? 'bad' : over ? undefined : 'good'}>{over ? t('schedule.over') : requiredOpen.length ? t('schedule.toFill', { count: requiredOpen.length }) : t('schedule.allCovered')}</Tag>
              <Tag>{cost != null ? t('schedule.hoursCost', { hours: <span className="num">{fmtHours(totalHours)}</span>, amount: fmtMoney(cost, d.org.currency) }) : <span className="num">{fmtHours(totalHours)}</span>}</Tag>
              {!published && <Tag kind="action">{t('schedule.draft')}</Tag>}
            </div>
            <WeekGrid weekStart={weekStart} members={d.members} shifts={shifts} open={open} availability={avail.windows} source={avail.source} flagged={flagged} roles={d.roles} timeOff={d.timeOff}
              onAdd={(memberId, date) => setDialog({ type: 'shift', memberId, date })}
              onEdit={shift => setDialog({ type: 'shift', shift })}
              onAssign={slot => setDialog({ type: 'assign', slot })} />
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
      {dialog?.type === 'share' && <ShareDialog data={d} weekStart={weekStart} shifts={shifts} open={requiredOpen} published={published} onClose={() => setDialog(null)} />}
      {dialog?.type === 'rebuild' && <Confirm title={t('schedule.rebuildTitle')} confirmLabel={t('schedule.rebuildConfirm')} onConfirm={() => build('all')} onClose={() => setDialog(null)}>{t('schedule.rebuildBody')}{underWay && ' ' + t('schedule.rebuildPast')}</Confirm>}
      {dialog?.type === 'publish' && <Confirm title={t('schedule.publishGapsTitle', { count: requiredOpen.length })} confirmLabel={t('schedule.publishAnyway')} onConfirm={publish} onClose={() => setDialog(null)}>{t('schedule.publishGapsBody')}</Confirm>}
      {dialog?.type === 'clear' && <Confirm title={t('schedule.clearTitle')} confirmLabel={t('schedule.clearButton')} onClose={() => setDialog(null)} onConfirm={clear}>{t('schedule.clearBody')}</Confirm>}
    </div>
  )
}
