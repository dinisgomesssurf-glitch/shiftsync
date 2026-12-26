import { useState } from 'react'
import { addDaysISO } from '../../lib/dates'
import { firstDay } from '../../lib/rota'
import { remember } from '../../lib/remember'
import { t } from '../../i18n'
import { Segmented } from '../../ui/kit'
import { usePhone } from '../../ui/useMedia'

/**
 * Day by day on a phone, the whole week on anything wider. People can switch to
 * the week on a phone too, and we remember it.
 * onWeek(weekStart) is called when someone swipes past the end of the week.
 */
export function useDayView(weekStart, onWeek) {
  const phone = usePhone()
  const [view, setViewState] = useState(() => (remember.get('view') === 'week' ? 'week' : 'day'))
  const [picked, setPicked] = useState({ week: null, day: 0 })
  const day = picked.week === weekStart ? picked.day : firstDay(weekStart)
  function setDay(i) {
    if (i >= 0 && i <= 6) return setPicked({ week: weekStart, day: i })
    const week = addDaysISO(weekStart, i < 0 ? -7 : 7)
    setPicked({ week, day: i < 0 ? 6 : 0 })
    onWeek(week)
  }
  return { phone, on: phone && view === 'day', view, setView: v => { setViewState(v); remember.set('view', v) }, day, setDay }
}

export function ViewSwitch({ view, setView }) {
  return <Segmented label={t('day.view')} value={view} onChange={setView} options={[['day', t('day.day')], ['week', t('day.week')]]} />
}
