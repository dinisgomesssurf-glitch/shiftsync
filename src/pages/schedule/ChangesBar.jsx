import { useState } from 'react'
import { api } from '../../data/hooks'
import { todayISO } from '../../lib/dates'
import { shiftChanges } from '../../lib/rota'
import { getLocale, intlLocale, t } from '../../i18n'
import { Button } from '../../ui/kit'
import { useToast } from '../../ui/Toast'
import ChangeList from './ChangeList'

const listNames = names => new Intl.ListFormat(intlLocale(), { type: 'conjunction' }).format(names)

/**
 * Shown on a published week once it differs from what the team was last told.
 * sent = { shifts } as they were then; null = nothing to compare with.
 */
export default function ChangesBar({ scheduleId, sent, shifts, members, meId, act }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!sent) return null
  // Your own shifts don't count: you made the change.
  const people = shiftChanges(sent.shifts, shifts, todayISO())
    .map(p => ({ ...p, member: members.find(m => m.id === p.userId) }))
    .filter(p => p.member && p.userId !== meId)
  if (!people.length) return null

  const names = people.map(p => p.member.name.split(' ')[0])
  const who = listNames(names.length > 4 ? [...names.slice(0, 3), t('changes.others', { count: names.length - 3 })] : names)

  async function send() {
    setBusy(true)
    await act(async () => {
      const r = await api.notifyChanges(scheduleId, getLocale())
      if (!r?.sent) toast(t('changes.notSent'), 'error')
      else if (r.failed) toast(t('changes.partlySent', { count: r.sent }), 'error')
      else toast(t('changes.sent', { count: r.sent }))
    }, { refresh: ['week'] })
    setBusy(false)
  }

  return (
    <section className="note note-warn changes-bar" aria-label={t('changes.title')}>
      <div className="grow">
        <b>{t('changes.title')}</b>
        <p>{t('changes.notTold', { count: names.length, names: who })}</p>
        {open && people.map(p => <div key={p.userId} className="changes-person"><b>{p.member.name}</b><ChangeList changes={p.changes} /></div>)}
      </div>
      <div className="row-wrap">
        <Button variant="primary" size="sm" icon="send" onClick={send} disabled={busy}>{busy ? t('changes.sending') : t('changes.send')}</Button>
        <Button size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? t('changes.hide') : t('changes.see')}</Button>
        <Button variant="quiet" size="sm" disabled={busy} onClick={() => act(() => api.markWeekSent(scheduleId), { done: t('changes.marked'), refresh: ['week'] })}>{t('changes.alreadyTold')}</Button>
      </div>
    </section>
  )
}
