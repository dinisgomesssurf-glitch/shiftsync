import { useMemo, useState } from 'react'
import { api, useAct, useApp, useOrgData, useWeek } from '../data/hooks'
import { addDaysISO, dayLong, fmtDayMonth, fmtWeekRange, hhmm, quarterHours, weekLabel, weekStartOf } from '../lib/dates'
import { NEVER } from '../lib/engineAdapter'
import { t } from '../i18n'
import { Button, LoadError, Segmented, Select, Spinner, TimeSelect } from '../ui/kit'

const ANY = { on: true, any: true, start: '09:00', end: '17:00' }
const OFF = { on: false, any: true, start: '09:00', end: '17:00' }
const isAny = r => hhmm(r.start_time) === '00:00' && hhmm(r.end_time) === '00:00'
const fromRow = r => (r && hhmm(r.start_time) !== NEVER ? (isAny(r) ? { ...ANY } : { on: true, any: false, start: hhmm(r.start_time), end: hhmm(r.end_time) }) : { ...OFF })
const toTimes = d => (d.any ? { start_time: '00:00', end_time: '00:00' } : { start_time: d.start, end_time: d.end })

export default function MyAvailability() {
  const { org, profile } = useApp()
  const orgQ = useOrgData(org.id)
  const [tab, setTab] = useState('usual')
  if (orgQ.error) return <LoadError error={orgQ.error} retry={orgQ.refetch} />
  if (!orgQ.data) return <Spinner />
  const mine = orgQ.data.defaults.filter(r => r.user_id === profile.id)
  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div><h1>{t('avail.title')}</h1><p>{t('avail.lead')}</p></div>
      </div>
      <div className="stack-lg">
        <Segmented label={t('avail.which')} value={tab} onChange={setTab} options={[['usual', t('avail.usual')], ['week', t('avail.oneWeek')]]} />
        {tab === 'usual'
          ? <UsualWeek key={JSON.stringify(mine)} orgId={org.id} userId={profile.id} rows={mine} />
          : <OneWeek orgId={org.id} userId={profile.id} usual={mine} />}
      </div>
    </div>
  )
}

function DayRows({ days, onChange, dates }) {
  const [last, setLast] = useState(null) // the day just changed offers to copy itself to the others
  const set = (i, patch) => { setLast(i); onChange(days.map((d, j) => (j === i ? { ...d, ...patch } : d))) }
  const same = (a, b) => a.on === b.on && (!a.on || (a.any === b.any && (a.any || (a.start === b.start && a.end === b.end))))
  const copy = (i, to) => onChange(days.map((d, j) => (j < to ? { ...days[i] } : d)))
  const differs = (i, to) => days.some((d, j) => j < to && !same(d, days[i]))
  return (
    <div className="card card-flush list">
      {days.map((d, i) => (
        <div key={i} className="avail-row">
          <div><b>{dayLong(i)}</b>{dates && <div className="small muted">{fmtDayMonth(dates[i])}</div>}</div>
          <div>
            <Segmented label={dayLong(i)} value={!d.on ? 'off' : d.any ? 'any' : 'set'}
              onChange={v => set(i, v === 'off' ? { on: false } : { on: true, any: v === 'any' })}
              options={[['off', t('avail.cantWork')], ['any', t('avail.any')], ['set', t('avail.between')]]} />
            {d.on && !d.any && (
              <div className="times">
                <TimeSelect aria-label={t('avail.from', { day: dayLong(i) })} value={d.start} onChange={start => set(i, start === d.end ? { start, end: quarterHours(start)[3] } : { start })} />
                <span className="muted">{t('avail.and')}</span>
                <TimeSelect aria-label={t('avail.until', { day: dayLong(i) })} value={d.end} after={d.start} onChange={end => set(i, { end })} />
              </div>
            )}
            {last === i && d.on && differs(i, 7) && (
              <div className="same-as">
                {i < 5 && differs(i, 5) && <Button size="sm" icon="copy" onClick={() => copy(i, 5)}>{t('avail.sameWeekdays')}</Button>}
                <Button size="sm" icon="copy" onClick={() => copy(i, 7)}>{t('avail.sameEvery')}</Button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function UsualWeek({ orgId, userId, rows }) {
  const act = useAct()
  const initial = useMemo(() => (rows.length ? [0, 1, 2, 3, 4, 5, 6].map(i => fromRow(rows.find(r => r.weekday === i))) : Array.from({ length: 7 }, () => ({ ...ANY }))), [rows])
  const [days, setDays] = useState(initial)
  const dirty = !rows.length || JSON.stringify(days) !== JSON.stringify(initial)
  const save = () => act(() => api.saveUsualWeek(orgId, userId, days.some(d => d.on)
    ? days.flatMap((d, i) => (d.on ? [{ weekday: i, ...toTimes(d) }] : []))
    : [{ weekday: 0, start_time: NEVER, end_time: NEVER }]), { done: t('avail.usualSaved'), refresh: ['org'] })
  return (
    <div className="stack">
      {!rows.length && <div className="note note-warn">{t('avail.notSet')}</div>}
      <p className="muted">{t('avail.setOnce')}</p>
      <DayRows days={days} onChange={setDays} />
      <div><Button variant="primary" size="lg" onClick={save} disabled={!dirty}>{dirty ? t('avail.saveUsual') : t('common.saved')}</Button></div>
    </div>
  )
}

function OneWeek({ orgId, userId, usual }) {
  const weeks = [0, 1, 2, 3, 4, 5].map(n => addDaysISO(weekStartOf(), n * 7))
  const [weekStart, setWeekStart] = useState(weeks[1])
  const q = useWeek(orgId, weekStart)
  if (q.error) return <LoadError error={q.error} retry={q.refetch} />
  return (
    <div className="stack">
      <Select label={t('avail.whichWeek')} value={weekStart} onChange={e => setWeekStart(e.target.value)}>
        {weeks.map(w => <option key={w} value={w}>{fmtWeekRange(w)}{weekLabel(w) ? ` (${weekLabel(w).toLocaleLowerCase()})` : ''}</option>)}
      </Select>
      {!q.data ? <Spinner /> : <OneWeekEditor key={weekStart + JSON.stringify(q.data.weekRows.filter(r => r.user_id === userId))} orgId={orgId} userId={userId} weekStart={weekStart} usual={usual} rows={q.data.weekRows.filter(r => r.user_id === userId)} />}
    </div>
  )
}

function OneWeekEditor({ orgId, userId, weekStart, usual, rows }) {
  const act = useAct()
  const changed = rows.length > 0
  const initial = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map(i => {
    if (changed) { const r = rows.find(x => x.day_index === i && x.is_available !== false); return fromRow(r) }
    return usual.length ? fromRow(usual.find(r => r.weekday === i)) : { ...ANY }
  }), [changed, rows, usual])
  const [days, setDays] = useState(initial)
  const dirty = JSON.stringify(days) !== JSON.stringify(initial)
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDaysISO(weekStart, i))
  const save = () => act(() => api.saveWeekAvailability(orgId, userId, weekStart, days.map((d, i) => ({ day_index: i, is_available: d.on, ...(d.on ? toTimes(d) : { start_time: '00:00', end_time: '00:00' }) }))), { done: t('avail.weekSaved'), refresh: ['week'] })
  return (
    <div className="stack">
      {changed
        ? <div className="note spread"><span>{t('avail.differs')}</span><Button size="sm" onClick={() => act(() => api.saveWeekAvailability(orgId, userId, weekStart, null), { done: t('avail.backToUsual'), refresh: ['week'] })}>{t('avail.useUsual')}</Button></div>
        : <p className="muted">{t('avail.follows')}</p>}
      <DayRows days={days} onChange={setDays} dates={dates} />
      <div><Button variant="primary" size="lg" onClick={save} disabled={!dirty}>{t('avail.saveWeek')}</Button></div>
    </div>
  )
}
