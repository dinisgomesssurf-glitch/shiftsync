import { useState } from 'react'
import { IS_DEMO } from '../../data/hooks'
import { todayISO } from '../../lib/dates'
import { remember } from '../../lib/remember'
import { shiftChanges } from '../../lib/rota'
import { t } from '../../i18n'
import { Button } from '../../ui/kit'
import ChangeList from '../schedule/ChangeList'

// What this person saw last time, per week, so a change stands out the next time
// they open the app, whether or not an email reached them. Kept on the device.
const demoSeen = {} // the demo starts over on every reload, so don't keep it
const load = key => (IS_DEMO ? demoSeen[key] : remember.get(key)) || {}
function save(key, week, shifts) {
  const all = { ...load(key), [week]: shifts.map(s => ({ user_id: s.user_id, date: s.date, start_time: s.start_time, end_time: s.end_time })) }
  const kept = Object.fromEntries(Object.entries(all).sort(([a], [b]) => b.localeCompare(a)).slice(0, 8))
  if (IS_DEMO) demoSeen[key] = kept; else remember.set(key, kept)
  return kept[week] || []
}

/** "This week changed since you last looked", until they press Got it. */
export default function WeekChanges({ orgId, userId, weekStart, shifts }) {
  const key = `seen.${orgId}.${userId}`
  const [seen, setSeen] = useState(() => load(key)[weekStart] || save(key, weekStart, shifts))
  const changes = shiftChanges(seen, shifts, todayISO())[0]?.changes || []
  if (!changes.length) return null
  return (
    <section className="note note-warn changes-bar" aria-label={t('changes.staffTitle')}>
      <div className="grow"><b>{t('changes.staffTitle')}</b><ChangeList changes={changes} /></div>
      <Button size="sm" onClick={() => setSeen(save(key, weekStart, shifts))}>{t('changes.gotIt')}</Button>
    </section>
  )
}
