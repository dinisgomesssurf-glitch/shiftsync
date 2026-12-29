import { fmtDayShort, timeRange } from '../../lib/dates'
import { t } from '../../i18n'
import { Tag } from '../../ui/kit'

const KIND = { added: 'good', moved: 'action', removed: 'bad' }

/** New, changed and removed shifts, one per line. changes: see shiftChanges(). */
export default function ChangeList({ changes }) {
  return (
    <ul className="changes">
      {changes.map((c, i) => (
        <li key={i}>
          <Tag kind={KIND[c.type]}>{t(`changes.${c.type}`)}</Tag>
          <span>{fmtDayShort(c.date)}, <b className={c.type === 'removed' ? 'gone' : undefined}>{timeRange(c.start, c.end)}</b>
            {c.was && <span className="muted"> {t('changes.was', { time: timeRange(c.was.start, c.was.end) })}</span>}</span>
        </li>
      ))}
    </ul>
  )
}
