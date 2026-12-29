import { fmtHours } from '../../lib/dates'
import { hoursCheck } from '../../lib/rota'
import { t } from '../../i18n'

/** "15h of 12h", with "3h over" in colour when it needs a look before publishing. */
export default function Hours({ hours, member, fair, check = true, className = '' }) {
  const target = member.target_hours != null ? Number(member.target_hours) : null
  const look = check ? hoursCheck(hours, member, fair) : null
  const about = n => fmtHours(Math.round(n)) // "7h under": a hint, so no decimals
  const words = look && {
    max: { text: t('hoursCheck.over', { hours: fmtHours(look.by) }), title: t('hoursCheck.maxTitle', { max: fmtHours(Number(member.max_hours)) }) },
    over: { text: t('hoursCheck.over', { hours: about(look.by) }), title: t('hoursCheck.overTitle') },
    under: { text: t('hoursCheck.under', { hours: about(look.by) }), title: t('hoursCheck.underTitle') },
  }[look.kind]
  return (
    <span className={`hours ${className}`}>
      <span className="num">{target ? t('grid.hoursOf', { hours: fmtHours(hours), target: fmtHours(target) }) : fmtHours(hours)}</span>
      {words && <span className={`look${look.kind === 'max' ? ' bad' : ''}`} title={words.title}>{words.text}</span>}
    </span>
  )
}
