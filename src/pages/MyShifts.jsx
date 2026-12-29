import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp, useOrgData, useWeek } from '../data/hooks'
import { addDaysISO, daysShort, daypart, fmtHours, fmtWeekRange, isISODate, parseISO, spanMinutes, timeRange, todayISO, weekLabel, weekStartOf } from '../lib/dates'
import { hoursOf, openingWeek, shiftName, workingWith } from '../lib/rota'
import { Button, IconButton, LoadError, Segmented, Spinner, Tag } from '../ui/kit'
import WeekGrid from './schedule/WeekGrid'
import DayView from './schedule/DayView'
import { useDayView, ViewSwitch } from './schedule/useDayView'
import NextShift from './shifts/NextShift'
import WeekChanges from './shifts/WeekChanges'
import { t } from '../i18n'
import { timeOffOn } from '../lib/timeOff'

export default function MyShifts() {
  const { org, profile } = useApp()
  const { week } = useParams()
  const navigate = useNavigate()
  // This week and next are always loaded: the next shift can be in either.
  const thisWeek = weekStartOf(), following = addDaysISO(thisWeek, 7)
  const thisQ = useWeek(org.id, thisWeek), nextQ = useWeek(org.id, following)
  const out = q => (q.data?.schedule?.published ? q.data.shifts : [])
  const weekStart = isISODate(week) ? weekStartOf(week)
    : openingWeek({ thisWeek, nextPublished: !!nextQ.data?.schedule?.published, myShifts: out(thisQ).filter(s => s.user_id === profile.id) })
  const orgQ = useOrgData(org.id)
  const weekQ = useWeek(org.id, weekStart)
  const [tab, setTab] = useState('me')
  const dayView = useDayView(weekStart, w => navigate(`/shifts/${w}`))
  if (orgQ.error || weekQ.error) return <LoadError error={orgQ.error || weekQ.error} retry={() => { orgQ.refetch(); weekQ.refetch() }} />
  if (!orgQ.data || !weekQ.data || (!week && nextQ.isLoading)) return <Spinner />

  const published = !!weekQ.data.schedule?.published
  const shifts = published ? weekQ.data.shifts : []
  const mine = shifts.filter(s => s.user_id === profile.id)
  const hours = hoursOf(shifts, profile.id)
  const myTimeOff = (orgQ.data.timeOff || []).filter(t => t.user_id === profile.id)
  const canSeeTeam = orgQ.data.org.staff_see_team !== false
  const today = todayISO()
  const go = n => navigate(`/shifts/${addDaysISO(weekStart, n * 7)}`)
  const roleName = id => orgQ.data.roles.find(r => r.id === id)?.name
  const withMe = s => workingWith(s, shifts).map(o => orgQ.data.members.find(m => m.id === o.user_id)?.name.split(' ')[0]).filter(Boolean)
  const nearNow = weekStart === thisWeek || weekStart === following
  const team = { tools: dayView.phone && <ViewSwitch {...dayView} />, readOnly: true, weekStart, members: orgQ.data.members, shifts, templates: orgQ.data.templates, roles: orgQ.data.roles, highlightId: profile.id }

  return (
    <div className={`page${tab === 'me' ? ' page-narrow' : ''}`}>
      <div className="page-head">
        <div className="weekbar">
          <IconButton icon="left" label={t('week.previous')} outlined onClick={() => go(-1)} />
          <IconButton icon="right" label={t('week.following')} outlined onClick={() => go(1)} />
          <div className="when" style={{ marginLeft: 6 }}><strong>{fmtWeekRange(weekStart)}</strong><span className="small muted">{weekLabel(weekStart) || parseISO(weekStart).getFullYear()}</span></div>
        </div>
        {canSeeTeam && published && <Segmented label={t('my.whose')} value={tab} onChange={setTab} options={[['me', t('my.mine')], ['team', t('my.team')]]} />}
      </div>

      {tab === 'me' && nearNow && (
        <NextShift shifts={[...out(thisQ), ...out(nextQ)]} meId={profile.id} members={orgQ.data.members} templates={orgQ.data.templates} roles={orgQ.data.roles} showTeam={canSeeTeam} />
      )}
      {published && tab === 'me' && <WeekChanges key={`${profile.id}-${weekStart}`} orgId={org.id} userId={profile.id} weekStart={weekStart} shifts={mine} />}

      {!published ? (
        <div className="card empty"><h2>{t('my.noneTitle')}</h2><p>{t('my.noneLead')}</p>
          <Button onClick={() => navigate('/availability')}>{t('my.checkAvailability')}</Button></div>
      ) : tab === 'team' ? (
        dayView.on ? <DayView {...team} day={dayView.day} onDay={dayView.setDay} /> : <WeekGrid {...team} />
      ) : (
        <div className="stack">
          <div className="row-wrap"><Tag kind="action">{t('my.shifts', { count: mine.length })}</Tag><Tag>{t('my.thisWeek', { hours: <span className="num">{fmtHours(hours)}</span> })}</Tag></div>
          <div className="card card-flush list">
            {daysShort().map((d, i) => {
              const date = addDaysISO(weekStart, i)
              const day = mine.filter(s => s.date === date).sort((a, b) => a.start_time.localeCompare(b.start_time))
              const away = timeOffOn(myTimeOff, profile.id, date)
              return (
                <div key={d} className={`day-card${day.length ? '' : ' rest'}${away === 'approved' ? ' away' : ''}`} style={date === today ? { boxShadow: 'inset 4px 0 0 var(--action)' } : undefined}>
                  <div className="d"><b>{parseISO(date).getDate()}</b><span>{d}</span></div>
                  <div className="grow stack" style={{ gap: 6 }}>
                    {day.length === 0 && <span>{away === 'approved' ? t('my.timeOff') : t('my.dayOff')}</span>}
                    {day.length > 0 && away === 'approved' && <span className="small away-note">{t('my.timeOffShift')}</span>}
                    {day.map(s => {
                      const others = canSeeTeam ? withMe(s) : []
                      return (
                        <div key={s.id} className={`chip ${daypart(s.start_time, s.end_time)}`} style={{ padding: '10px 12px', fontSize: 16 }}>
                          <span>{timeRange(s.start_time, s.end_time)}
                            <small style={{ fontSize: 13 }}>{[shiftName(orgQ.data.templates, s), roleName(s.role_id), s.break_minutes ? t('my.break', { minutes: s.break_minutes }) : null, others.length ? t('my.with', { names: others.join(', ') }) : null].filter(Boolean).join(' · ') || fmtHours((spanMinutes(s.start_time, s.end_time)) / 60)}</small>
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
