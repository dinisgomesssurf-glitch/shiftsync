import { useRef } from 'react'
import { addDaysISO, dayLong, daypart, dayShort, fmtDayLong, fmtHours, parseISO, timeRange, todayISO } from '../../lib/dates'
import { dayGroups, hoursOf, paidHours } from '../../lib/rota'
import { timeOffOn } from '../../lib/timeOff'
import { t } from '../../i18n'
import { Avatar, Button, Tag } from '../../ui/kit'
import Icon from '../../ui/Icon'
import Hours from './Hours'

// The rota on a phone: one day at a time, each shift with the people on it.
// Swipe or tap the strip to change day. readOnly = the staff view of the team.
export default function DayView({ weekStart, day, onDay, members, shifts, open = [], templates, availability, fair, flagged = new Set(), roles = [], timeOff = [], readOnly, highlightId, tools, onAdd, onEdit, onAssign }) {
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDaysISO(weekStart, i))
  const date = dates[day], today = todayISO()
  const memberOf = id => members.find(m => m.id === id)
  const roleName = id => roles.find(r => r.id === id)?.name
  const groups = dayGroups({ date, shifts, open: readOnly ? [] : open, templates })
  const working = shifts.filter(s => s.date === date && s.user_id)
  const people = new Set(working.map(s => s.user_id)).size

  // Swiping past Sunday or Monday moves to the next or previous week.
  const touch = useRef(null)
  const onTouchStart = e => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }
  const onTouchEnd = e => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) onDay(day + (dx < 0 ? 1 : -1))
  }

  // Who else could work, and who can't, so a gap can be filled without leaving the day.
  const rest = readOnly ? [] : members.filter(m => !working.some(s => s.user_id === m.id)).map(m => {
    const away = timeOffOn(timeOff, m.id, date)
    return { m, away, free: !away && (!availability || availability.some(w => w.memberId === m.id && w.date === date)) }
  })
  const free = rest.filter(r => r.free), off = rest.filter(r => !r.free)
  const first = m => m.name.split(' ')[0]

  return (
    <div className="dayview" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="daystrip" role="group" aria-label={t('day.pick')}>
        {dates.map((d, i) => {
          const need = readOnly ? 0 : open.filter(o => o.date === d && o.required).length
          const mine = highlightId && shifts.some(s => s.user_id === highlightId && s.date === d)
          return (
            <button key={d} type="button" className={d === today ? 'today' : undefined} aria-pressed={i === day} onClick={() => onDay(i)}
              aria-label={`${dayLong(i)} ${parseISO(d).getDate()}${need ? `, ${t('grid.toFill', { count: need })}` : ''}`}>
              <span>{dayShort(i)}</span><b>{parseISO(d).getDate()}</b>
              <i className={need ? 'need' : mine ? 'mine' : undefined} />
            </button>
          )
        })}
      </div>

      <div className="day-title">
        <div>
          <h2>{fmtDayLong(date)}</h2>
          {people > 0 && <span className="small muted">{t('grid.people', { count: people })}{!readOnly && <> · <span className="num">{fmtHours(working.reduce((a, s) => a + paidHours(s), 0))}</span></>}</span>}
        </div>
        {tools}
      </div>

      {groups.length === 0 && <div className="card muted">{t('day.nobody')}</div>}
      {groups.map(g => (
        <section key={g.key} className="card card-flush shift-group" aria-label={`${g.name || ''} ${timeRange(g.start, g.end)}`.trim()}>
          <div className={`shift-head ${daypart(g.start, g.end)}`}>
            <b>{timeRange(g.start, g.end)}</b>{g.name && <span>{g.name}</span>}
          </div>
          <div className="list">
            {g.shifts.map(s => {
              const m = memberOf(s.user_id)
              const Row = readOnly ? 'div' : 'button'
              const notes = [roleName(s.role_id), s.kind === 'trial' && t('grid.trial')].filter(Boolean).join(' · ')
              return (
                <Row key={s.id} {...(readOnly ? {} : { type: 'button', onClick: () => onEdit(s) })} className={`list-item${highlightId === s.user_id ? ' me' : ''}`}>
                  <Avatar name={m?.name} id={s.user_id} />
                  <span className="grow">
                    <b className="line">{m?.name || t('common.someone')}</b>
                    {notes && <span className="small muted line">{notes}</span>}
                    {flagged.has(String(s.id)) && <span className="small flag-note line">{t('day.breaksRule')}</span>}
                  </span>
                  {!readOnly && m && <Hours hours={hoursOf(shifts, m.id)} member={m} fair={fair?.[m.id]} className="small row-end" />}
                  {s.locked && <span className="muted" title={t('day.pinned')}><Icon name="lock" size={15} /></span>}
                </Row>
              )
            })}
            {g.open.map(o => (
              <button key={o.key} type="button" className="list-item" onClick={() => onAssign(o)}>
                <span className={`empty-seat${o.required ? ' need' : ''}`} aria-hidden="true"><Icon name="plus" size={16} /></span>
                <span className={`grow${o.required ? ' need-text' : ' muted'}`}>{o.required ? t('day.empty') : t('day.extra')}</span>
                <span className="small assign">{t('schedule.assign')}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      {!readOnly && (
        <div className="stack day-rest">
          {free.length > 0 && (
            <div>
              <h3>{t('day.free')}</h3>
              <div className="row-wrap">{free.map(({ m }) => <Button key={m.id} size="sm" icon="plus" aria-label={t('grid.addFor', { name: m.name, day: dayShort(day) })} onClick={() => onAdd(m.id, date)}>{first(m)}</Button>)}</div>
            </div>
          )}
          {off.length > 0 && (
            <div>
              <h3>{t('day.off')}</h3>
              <div className="row-wrap">{off.map(({ m, away }) => <Tag key={m.id} kind={away === 'pending' ? 'warn' : undefined}>{first(m)}{away && ` · ${away === 'approved' ? t('grid.timeOff') : t('grid.askedOff')}`}</Tag>)}</div>
            </div>
          )}
          <div><Button icon="plus" onClick={() => onAdd((free[0] || rest[0])?.m.id || members[0].id, date)}>{t('shift.add')}</Button></div>
        </div>
      )}
    </div>
  )
}
