import { addDaysISO, daypart, fmtDayLong, hhmm, parseISO, shortTime, timeRange, todayISO } from '../../lib/dates'
import { nextShift, shiftName, workingWith } from '../../lib/rota'
import { intlLocale, t } from '../../i18n'

/** The first thing staff look for: when do I work next, and with whom. */
export default function NextShift({ shifts, meId, members, templates, roles, showTeam }) {
  const next = nextShift(shifts.filter(s => s.user_id === meId))
  if (!next) return null
  const s = next.shift, today = todayISO()
  const day = s.date === today ? t('next.today') : s.date === addDaysISO(today, 1) ? t('next.tomorrow') : fmtDayLong(s.date)
  const inDays = Math.round((parseISO(s.date) - parseISO(today)) / 86400000)
  const names = showTeam ? workingWith(s, shifts).map(o => members.find(m => m.id === o.user_id)?.name.split(' ')[0]).filter(Boolean) : []
  const withWhom = names.length ? t('my.with', { names: new Intl.ListFormat(intlLocale()).format([...new Set(names)]) }) : null
  const details = [shiftName(templates, s), roles.find(r => r.id === s.role_id)?.name, s.break_minutes ? t('my.break', { minutes: s.break_minutes }) : null].filter(Boolean)
  return (
    <section className={`next-shift ${daypart(s.start_time, s.end_time)}`} aria-label={t('next.title')}>
      <span className="when-label">{next.now ? t('next.now', { time: shortTime(hhmm(s.end_time)) }) : t('next.title')}{inDays > 1 && ` · ${t('next.inDays', { count: inDays })}`}</span>
      <strong><span className="day">{day},</span> <span className="num">{timeRange(s.start_time, s.end_time)}</span></strong>
      {details.length > 0 && <span>{details.join(' · ')}</span>}
      {withWhom && <span>{withWhom}</span>}
    </section>
  )
}
