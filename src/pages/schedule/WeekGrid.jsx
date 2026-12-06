import { addDaysISO, dayShort, daypart, parseISO, spanMinutes, timeRange, todayISO, fmtHours } from '../../lib/dates'
import { t } from '../../i18n'
import { Avatar } from '../../ui/kit'
import Icon from '../../ui/Icon'

// The rota: people down the side, days across the top.
// readOnly = the staff view of the team's week.
export default function WeekGrid({ weekStart, members, shifts, open = [], availability, source = {}, flagged = new Set(), roles = [], readOnly, highlightId, onAdd, onEdit, onAssign }) {
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDaysISO(weekStart, i))
  const today = todayISO()
  const roleName = id => roles.find(r => r.id === id)?.name
  const hoursOf = id => shifts.filter(s => s.user_id === id).reduce((a, s) => a + (spanMinutes(s.start_time, s.end_time) - (s.break_minutes || 0)) / 60, 0)
  const isFree = (id, date) => !availability || availability.some(w => w.memberId === id && w.date === date)
  const rows = open.length && !readOnly ? [{ open: true }, ...members] : members

  return (
    <div className="grid-wrap">
      <div className="grid" role="table" aria-label={t('grid.label')}>
        <div className="g-head g-name" role="columnheader"><span className="small muted">{t('grid.people', { count: members.length })}</span></div>
        {dates.map((d, i) => {
          const need = open.filter(o => o.date === d && o.required).length
          return (
            <div key={d} className={`g-head${d === today ? ' today' : ''}`} role="columnheader">
              <span className="dow">{dayShort(i)}</span><span className="date">{parseISO(d).getDate()}</span>
              {!readOnly && need > 0 && <span className="cover short">{t('grid.toFill', { count: need })}</span>}
            </div>
          )
        })}

        {rows.map((m, r) => {
          const last = r === rows.length - 1 ? ' g-last' : ''
          if (m.open) return [
            <div key="open-name" className={`g-name g-open-row${last}`} role="rowheader"><div className="who"><b>{t('grid.openShifts')}</b><span>{t('grid.tapToAssign')}</span></div></div>,
            ...dates.map(d => (
              <div key={`open-${d}`} className={`g-cell g-open-row${last}`} role="cell">
                {open.filter(o => o.date === d).map(o => (
                  <button key={o.key} type="button" className={`chip open${o.required ? '' : ' optional'}`} onClick={() => onAssign(o)}>
                    <span>{timeRange(o.start, o.end)}<small>{o.required ? o.name : t('grid.extra', { name: o.name })}</small></span>
                  </button>
                ))}
              </div>
            )),
          ]
          const h = hoursOf(m.id)
          const target = m.target_hours != null ? Number(m.target_hours) : null
          return [
            <div key={m.id} className={`g-name${last}`} role="rowheader" style={highlightId === m.id ? { background: 'var(--action-soft)' } : undefined}>
              <Avatar name={m.name} id={m.id} />
              <div className="who">
                <b>{m.name}</b>
                {source[m.id] === 'none' ? <span className="off">{t('grid.noAvailability')}</span>
                  : <span className="num">{target ? t('grid.hoursOf', { hours: fmtHours(h), target: fmtHours(target) }) : fmtHours(h)}</span>}
              </div>
            </div>,
            ...dates.map(d => {
              const mine = shifts.filter(s => s.user_id === m.id && s.date === d).sort((a, b) => a.start_time.localeCompare(b.start_time))
              const free = isFree(m.id, d)
              return (
                <div key={`${m.id}-${d}`} className={`g-cell${free ? '' : ' off'}${last}`} role="cell" title={free ? undefined : t('grid.notAvailable', { name: m.name })}>
                  {mine.map(s => {
                    const Tag = readOnly ? 'div' : 'button'
                    return (
                      <Tag key={s.id} {...(readOnly ? {} : { type: 'button', onClick: () => onEdit(s) })}
                        className={`chip ${daypart(s.start_time, s.end_time)}${s.kind === 'trial' ? ' trial' : ''}${flagged.has(String(s.id)) ? ' flag' : ''}`}>
                        <span>{timeRange(s.start_time, s.end_time)}{(s.role_id && roleName(s.role_id)) || s.kind === 'trial' ? <small>{s.kind === 'trial' ? t('grid.trial') : roleName(s.role_id)}</small> : null}</span>
                        {s.locked && <Icon name="lock" size={13} />}
                      </Tag>
                    )
                  })}
                  {!readOnly && (mine.length === 0
                    ? <button type="button" className="add" aria-label={t('grid.addFor', { name: m.name, day: dayShort(dates.indexOf(d)) })} onClick={() => onAdd(m.id, d)}><Icon name="plus" /></button>
                    : <button type="button" className="add-more" onClick={() => onAdd(m.id, d)}>{t('grid.addMore')}</button>)}
                  {!free && mine.length === 0 && <span className="avail-hint">{t('grid.off')}</span>}
                </div>
              )
            }),
          ]
        })}
      </div>
    </div>
  )
}

export function Legend() {
  return (
    <div className="legend" aria-label={t('legend.label')}>
      <span><i style={{ background: 'var(--morning)' }} />{t('legend.morning')}</span>
      <span><i style={{ background: 'var(--midday)' }} />{t('legend.midday')}</span>
      <span><i style={{ background: 'var(--evening)' }} />{t('legend.evening')}</span>
      <span><i style={{ background: 'var(--night)' }} />{t('legend.night')}</span>
      <span><i style={{ background: 'repeating-linear-gradient(135deg, #fff 0 3px, #d9cfbf 3px 5px)' }} />{t('legend.unavailable')}</span>
    </div>
  )
}
